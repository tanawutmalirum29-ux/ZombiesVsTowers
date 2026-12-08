const notices = [];
let activeText = null;

export function showToast(text, color = "#baff3d") {
  if (!text || text === activeText || notices.some(notice => notice.text === text)) return;
  notices.push({ text, color });
  if (activeText === null) showNext();
}

function showNext() {
  const { text, color } = notices.shift();
  const toast = document.getElementById("uxToast");
  activeText = text;
  toast.style.setProperty("--toast-color", color);
  toast.textContent = text;
  toast.classList.add("app-toast-in");
  setTimeout(() => {
    toast.classList.remove("app-toast-in");
    setTimeout(() => {
      toast.textContent = "";
      activeText = null;
      if (notices.length) showNext();
    }, 200);
  }, 2400);
}
