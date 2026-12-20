"use strict";

if (navigator.clipboard) {
  for (const button of document.querySelectorAll(".copy-code")) {
    button.hidden = false;
    button.addEventListener("click", async () => {
      const code = button.closest(".code-block").querySelector("code");
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = "已複製";
      } catch {
        button.textContent = "請選取程式碼複製";
      }
    });
  }
}
