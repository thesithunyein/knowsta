(() => {
  const storageKey = "knowsta-theme";
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let theme = "dark";

  try {
    if (localStorage.getItem(storageKey) === "light") theme = "light";
  } catch {
    // Use the default when browser storage is unavailable.
  }

  const apply = () => {
    root.dataset.theme = theme;
    themeColor.content = theme === "light" ? "#fbf9f7" : "#141414";
  };
  apply();

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector("#theme-toggle");
    const updateToggle = () => {
      const next = theme === "light" ? "Dark" : "Light";
      toggle.textContent = next;
      toggle.setAttribute("aria-label", `Switch to ${next.toLowerCase()} mode`);
    };

    updateToggle();
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      theme = theme === "light" ? "dark" : "light";
      apply();
      updateToggle();

      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // The switch still works for the current page.
      }
    });
  });
})();
