// Module scripts are deferred. A late network response can arrive after DOMContentLoaded.
import("./main.js").then(({ init }) => init()).catch(error => {
  console.error("Game startup failed", error);
  const panel = document.createElement("section");
  panel.className = "boot-error";
  panel.setAttribute("role", "alert");
  const title = document.createElement("h2");
  title.textContent = "โหลดเกมไม่สำเร็จ";
  const message = document.createElement("p");
  message.textContent = error.message;
  const retry = document.createElement("button");
  retry.className = "primary-action";
  retry.textContent = "ลองอีกครั้ง";
  retry.onclick = () => location.reload();
  panel.append(title, message, retry);
  document.body.append(panel);
});
