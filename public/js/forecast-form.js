document.querySelectorAll('input[type="range"][name="probability"]').forEach((slider) => {
  const row = slider.closest(".slider-row");
  const output = row.querySelector(".slider-value");
  const text = row.querySelector(".slider-text");

  function update() {
    const value = Number(slider.value);
    output.textContent = `${value}%`;
    text.textContent = `${value}% ${slider.dataset.outcomeA} · ${100 - value}% ${slider.dataset.outcomeB}`;
  }

  slider.addEventListener("input", update);
  update();
});
