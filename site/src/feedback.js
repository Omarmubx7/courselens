const form = document.getElementById("form");
const button = document.getElementById("send");
const result = document.getElementById("result");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.version = new URLSearchParams(location.search).get("v") || "";
  button.disabled = true;
  result.className = "";
  result.textContent = "Sending…";
  try {
    const r = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.ok) throw new Error(body.error || "Could not send. Try again later.");
    form.hidden = true;
    result.className = "ok";
    result.textContent = "Sent. Thank you! / تم الإرسال، شكرًا لك!";
  } catch (err) {
    // The form keeps what was typed, so pressing Send again works.
    result.textContent = err instanceof TypeError ? "No connection. Check your internet and press Send again." : err.message;
    button.disabled = false;
  }
});
