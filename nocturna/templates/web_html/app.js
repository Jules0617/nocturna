// Nocturna — logique front-end générée
document.addEventListener("DOMContentLoaded", () => {
  const cta = document.getElementById("cta");
  if (cta) {
    cta.addEventListener("click", () => {
      document.getElementById("features")?.scrollIntoView({ behavior: "smooth" });
    });
  }
  console.log("{{TITLE}} — prêt ✅");
});
