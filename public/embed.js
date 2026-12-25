/* MedspaDesk embeddable chat loader (no dependencies)
 * Usage:
 * <script async src="https://medspa-desk.vercel.app/embed.js" data-clinic="glow-aesthetics-demo" data-color="#047857"></script>
 */
(function () {
  if (window.__medspadeskLoaded) return;
  window.__medspadeskLoaded = true;

  var script = document.currentScript;
  if (!script) {
    var scripts = document.getElementsByTagName("script");
    script = scripts[scripts.length - 1];
  }
  if (!script || !script.src) return;

  var origin = new URL(script.src).origin;
  var clinic = (script.getAttribute("data-clinic") || "glow-aesthetics-demo").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 60);
  var color = script.getAttribute("data-color") || "#047857";
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) color = "#047857";
  var mode = script.getAttribute("data-mode") || "floating";
  var widgetUrl = origin + "/widget?clinic=" + encodeURIComponent(clinic) + "&color=" + encodeURIComponent(color);

  function el(tag, attrs, styles) {
    var node = document.createElement(tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    for (var s in styles) node.style[s] = styles[s];
    return node;
  }

  if (mode === "inline") {
    var mount = script.getAttribute("data-target")
      ? document.querySelector(script.getAttribute("data-target"))
      : document.querySelector("[data-medspadesk-widget]");
    if (!mount) return;
    var frame = el("iframe", {
      src: widgetUrl + "&mode=inline",
      title: "MedspaDesk appointment assistant",
      loading: "lazy",
      allow: "clipboard-write",
    }, {
      width: "100%",
      height: "560px",
      border: "0",
      borderRadius: "16px",
      maxWidth: "420px",
    });
    mount.appendChild(frame);
    return;
  }

  var wrap = el("div", { "data-medspadesk-root": "1" }, {
    position: "fixed",
    bottom: "20px",
    right: "20px",
    zIndex: "2147483000",
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
  });

  var panel = el("div", { "aria-label": "Chat window" }, {
    display: "none",
    width: "360px",
    maxWidth: "calc(100vw - 32px)",
    height: "560px",
    maxHeight: "calc(100vh - 100px)",
    marginBottom: "12px",
    borderRadius: "16px",
    overflow: "hidden",
    boxShadow: "0 20px 50px rgba(15,23,42,0.22)",
  });
  var iframe = el("iframe", {
    src: widgetUrl,
    title: "MedspaDesk appointment assistant",
    allow: "clipboard-write",
  }, { width: "100%", height: "100%", border: "0", display: "block" });
  panel.appendChild(iframe);

  var button = el("button", {
    type: "button",
    "aria-label": "Open chat",
    "aria-expanded": "false",
  }, {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "13px 20px",
    border: "0",
    borderRadius: "999px",
    background: color,
    color: "#ffffff",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
    boxShadow: "0 10px 25px rgba(15,23,42,0.18)",
    marginLeft: "auto",
  });
  button.textContent = "Chat with us";
  var dot = el("span", {}, {
    width: "8px", height: "8px", borderRadius: "50%", background: "#fda4af", display: "inline-block",
  });
  button.insertBefore(dot, button.firstChild);

  function setOpen(open) {
    panel.style.display = open ? "block" : "none";
    button.setAttribute("aria-expanded", open ? "true" : "false");
    button.textContent = open ? "Close chat" : "Chat with us";
    button.insertBefore(dot, button.firstChild);
    if (open && iframe.contentWindow) {
      // Ensure the widget UI is open after a close/reopen cycle.
      iframe.contentWindow.postMessage("medspadesk:open", "*");
    }
  }

  button.addEventListener("click", function () {
    setOpen(panel.style.display !== "block");
  });
  window.addEventListener("message", function (event) {
    if (event.source === iframe.contentWindow && event.data === "medspadesk:close") setOpen(false);
  });

  wrap.appendChild(panel);
  wrap.appendChild(button);
  (document.body || document.documentElement).appendChild(wrap);
})();
