"""Prints the functions and classes of Python source files as JSON, for
scripts/generate-sdk-api.mjs: names, signatures, decorators and docstrings,
read with the ast module so nothing is imported or run.

    python scripts/sdk-api/pyapi.py <file.py or file.pyi> ...
"""

import ast
import json
import sys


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
    # Attributes __init__ sets on self, with their annotation if they have one.
    attributes = {}
    for child in node.body:
        if isinstance(child, ast.FunctionDef) and child.name == "__init__":
            for statement in ast.walk(child):
                targets = []
                if isinstance(statement, ast.Assign):
                    targets = [(t, None) for t in statement.targets]
                    targets = [(e, None) for t, _ in targets for e in (t.elts if isinstance(t, ast.Tuple) else [t])]
                elif isinstance(statement, ast.AnnAssign):
                    targets = [(statement.target, ast.unparse(statement.annotation))]
                for target, annotation in targets:
                    if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and target.value.id == "self":
                        if annotation or target.attr not in attributes:
                            attributes[target.attr] = annotation
    return {
        "name": node.name,
        "kind": "class",
        "attributes": [{"name": k, "annotation": v} for k, v in attributes.items()],
        "bases": [ast.unparse(b) for b in node.bases],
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
    return {"doc": ast.get_docstring(tree), "all": exports, "items": items}


if __name__ == "__main__":
    json.dump({path: module(path) for path in sys.argv[1:]}, sys.stdout)
