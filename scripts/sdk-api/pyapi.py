"""Prints the functions and classes of Python source files as JSON, for
scripts/generate-sdk-api.mjs: names, signatures, decorators and docstrings,
read with the ast module so nothing is imported or run.

    python scripts/sdk-api/pyapi.py <file.py or file.pyi> ...
"""

import ast
import inspect
import json
import sys


def attribute_docs(body):
    """Attribute docstrings: the string literal right after an assignment,
    as Sphinx reads them. Keys are the names assigned (``x`` or ``self.x``)."""
    docs = {}
    for statement, after in zip(body, body[1:]):
        if not (isinstance(after, ast.Expr) and isinstance(after.value, ast.Constant) and isinstance(after.value.value, str)):
            continue
        if isinstance(statement, ast.Assign):
            targets = statement.targets
        elif isinstance(statement, ast.AnnAssign):
            targets = [statement.target]
        else:
            continue
        for target in targets:
            name = assigned_name(target)
            if name:
                docs[name] = inspect.cleandoc(after.value.value)
    return docs


def assigned_name(target):
    if isinstance(target, ast.Name):
        return target.id
    if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and target.value.id == "self":
        return "self." + target.attr
    return None


def assignments(body):
    """Module or class body assignments to plain names: (name, annotation, value)."""
    out = []
    for statement in body:
        if isinstance(statement, ast.AnnAssign) and isinstance(statement.target, ast.Name):
            value = ast.unparse(statement.value) if statement.value else None
            out.append((statement.target.id, ast.unparse(statement.annotation), value))
        elif isinstance(statement, ast.Assign):
            for target in statement.targets:
                if isinstance(target, ast.Name):
                    out.append((target.id, None, ast.unparse(statement.value)))
    return out


def signature(node):
    """The parameter list as written, without annotations' surrounding noise."""
    return ast.unparse(node.args)


def function(node):
    return {
        "name": node.name,
        "kind": "function",
        "args": signature(node),
        "returns": ast.unparse(node.returns) if node.returns else None,
        "decorators": [ast.unparse(d) for d in node.decorator_list],
        "doc": ast.get_docstring(node),
        "line": node.lineno,
    }


def klass(node):
    members = []
    slots = []
    for child in node.body:
        if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
            members.append(function(child))
        elif isinstance(child, ast.Assign):
            for target in child.targets:
                if isinstance(target, ast.Name) and target.id == "__slots__":
                    value = child.value
                    if isinstance(value, (ast.Tuple, ast.List)):
                        slots = [e.value for e in value.elts if isinstance(e, ast.Constant)]
    # Attributes: those the class body declares (dataclass fields, or
    # annotations next to __slots__), then those __init__ sets on self, with
    # their annotation and docstring where they have one.
    attributes = {}
    defaults = {}
    docs = {}
    class_docs = attribute_docs(node.body)
    for name, annotation, value in assignments(node.body):
        if name.startswith("__") and name.endswith("__"):
            continue
        attributes[name] = annotation
        defaults[name] = value
        if name in class_docs:
            docs[name] = class_docs[name]
    for child in node.body:
        if isinstance(child, ast.FunctionDef) and child.name == "__init__":
            for name, doc in attribute_docs(child.body).items():
                if name.startswith("self.") and name[5:] not in docs:
                    docs[name[5:]] = doc
            for statement in ast.walk(child):
                targets = []
                if isinstance(statement, ast.Assign):
                    targets = [(t, None) for t in statement.targets]
                    targets = [(e, None) for t, _ in targets for e in (t.elts if isinstance(t, ast.Tuple) else [t])]
                elif isinstance(statement, ast.AnnAssign):
                    targets = [(statement.target, ast.unparse(statement.annotation))]
                for target, annotation in targets:
                    if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and target.value.id == "self":
                        if (annotation and not attributes.get(target.attr)) or target.attr not in attributes:
                            attributes[target.attr] = annotation
    return {
        "name": node.name,
        "kind": "class",
        "attributes": [{"name": k, "annotation": v, "default": defaults.get(k), "doc": docs.get(k)} for k, v in attributes.items()],
        "bases": [ast.unparse(b) for b in node.bases],
        "decorators": [ast.unparse(d) for d in node.decorator_list],
        "doc": ast.get_docstring(node),
        "slots": slots,
        "members": members,
        "line": node.lineno,
    }


def module(path):
    with open(path, encoding="utf-8") as handle:
        tree = ast.parse(handle.read(), filename=path)
    items = []
    exports = None
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            items.append(function(node))
        elif isinstance(node, ast.ClassDef):
            items.append(klass(node))
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "__all__":
                    exports = [e.value for e in node.value.elts if isinstance(e, ast.Constant)]
    docs = attribute_docs(tree.body)
    attributes = [
        {"name": name, "annotation": annotation, "doc": docs.get(name)}
        for name, annotation, _ in assignments(tree.body)
        if name != "__all__"
    ]
    return {"doc": ast.get_docstring(tree), "all": exports, "items": items, "attributes": attributes}


if __name__ == "__main__":
    json.dump({path: module(path) for path in sys.argv[1:]}, sys.stdout)
