document.getElementById("form").onsubmit = (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  const body = [...data.entries()].map(([k, v]) => k + ": " + v).join("\n");
  // Replace the mailto with a real form URL when available.
  const mailto = "mailto:omarmubaidincs@gmail.com?subject=HTU+Bridge+Pilot+Feedback&body=" + encodeURIComponent(body);
  window.open(mailto, "_blank");
  document.getElementById("form").style.display = "none";
  document.getElementById("thanks").style.display = "";
};
