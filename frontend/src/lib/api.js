import axios from "axios";
import { toast } from "sonner";

const SAME_ORIGIN = typeof document !== "undefined" && document.querySelector('meta[name="ssm-api"]')?.content === "same-origin";
export const ORIGIN = SAME_ORIGIN ? window.location.origin : process.env.REACT_APP_BACKEND_URL;
export const API = `${ORIGIN}/api`;
export const http = axios.create({ baseURL: API });

export const errMsg = (e, t = (s) => s) => {
  const d = e?.response?.data?.detail;
  if (d?.code) return `${d.code} · ${t(d.message.split(":")[0])}${d.message.includes(":") ? ":" + d.message.split(":").slice(1).join(":") : ""}`;
  return `ERR_0x10FF · ${e?.message || "Unknown error"}`;
};

export const notifyError = (e, t) => toast.error(errMsg(e, t));

export async function blobError(e) {
  if (e?.response?.data instanceof Blob) {
    try { e.response.data = JSON.parse(await e.response.data.text()); } catch { /* not JSON */ }
  }
  return e;
}

export async function downloadBlob(path, params, fallbackName) {
  const res = await http.get(path, { params, responseType: "blob" }).catch(async (e) => { throw await blobError(e); });
  const cd = res.headers["content-disposition"] || "";
  const star = cd.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = cd.match(/filename="?([^";]+)"?/);
  const name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : fallbackName;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const fileUrl = (sid) => `${API}/scripts/${sid}/file`;
