// An SVG that came from a script's result, made safe to put in the page.
//
// A BioLang plot is an SVG string, and so is any string a script chooses to
// return that starts with "<svg". Set as markup, such a string runs whatever
// handlers it carries. This parses it as a document of its own, removes what
// can run or load, and returns a node to append; null if it is not an SVG.
//
//   var node = BlSafeSvg.sanitize(text);
//   if (node) target.appendChild(node);
(function () {
  "use strict";

  var BLOCKED = "script,style,foreignObject,iframe,object,embed,audio,video,animate,set,animateTransform,animateMotion";
  var MAX_LENGTH = 5 * 1024 * 1024;

  function sanitize(markup) {
    if (typeof markup !== "string" || !/^\s*<svg[\s>]/i.test(markup) || markup.length > MAX_LENGTH) return null;
    var parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
    if (parsed.querySelector("parsererror")) return null;
    var root = parsed.documentElement;
    if (!root || root.localName !== "svg") return null;
    root.querySelectorAll(BLOCKED).forEach(function (node) { node.remove(); });
    [root].concat(Array.from(root.querySelectorAll("*"))).forEach(function (node) {
      Array.from(node.attributes).forEach(function (attribute) {
        var name = attribute.name.toLowerCase();
        var value = attribute.value.replace(/\s+/g, "");
        var runs = name.indexOf("on") === 0 || /(?:javascript|vbscript|data):/i.test(value);
        var loads = name === "style" && /url\(/i.test(value);
        // A link may point inside the drawing (a gradient, a clip path) and nowhere else.
        var leaves = (name === "href" || /:href$/.test(name)) && value && value.charAt(0) !== "#";
        if (runs || loads || leaves) node.removeAttribute(attribute.name);
      });
    });
    return document.importNode(root, true);
  }

  window.BlSafeSvg = { sanitize: sanitize };
})();
