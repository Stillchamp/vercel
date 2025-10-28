const API_BASE_URL =
  ((import.meta as any).env?.VITE_API_BASE_URL as string) || 'http://127.0.0.1:9000';

export async function downloadBeneficiariesTemplate() {
  // Static template from /public
  const res = await fetch('/beneficiaries_template.xlsx');
  if (!res.ok) throw new Error('Failed to download template');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'beneficiaries_template.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function uploadBeneficiariesBulk(file: File) {
  const token = localStorage.getItem('token');
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE_URL}/api/beneficiaries/bulk-upload`, {
    method: 'POST',
    headers: { Authorization: token ? `Bearer ${token}` : '' },
    body: form,
  });

  const text = await res.text();
  if (!res.ok) {
    // Try to parse JSON error, else return raw text
    let msg = text;
    try { msg = (JSON.parse(text)?.message || msg); } catch {}
    throw new Error(`Upload failed (${res.status}): ${msg}`);
  }
  return JSON.parse(text); // { total, created, skipped } or your payload
}

export async function getBeneficiaries(opts?: { noCache?: boolean }) {
  const token = localStorage.getItem('token');

  const headers: HeadersInit = {
    Accept: 'application/json',
    Authorization: token ? `Bearer ${token}` : '',
    ...(opts?.noCache
      ? { 'Cache-Control': 'no-store, no-cache, max-age=0', Pragma: 'no-cache' }
      : { 'Cache-Control': 'no-cache' }),
  };

  const res = await fetch(`${API_BASE_URL}/api/beneficiaries`, {
    method: 'GET',
    headers,
    cache: (opts?.noCache ? 'no-store' : 'no-cache') as RequestCache,
  });
  if (!res.ok) throw new Error(`Failed to fetch beneficiaries (${res.status})`);
  return res.json();
}

export type CreateBeneficiaryPayload = {
  name: string;
  email?: string;
  category: string;
  award_type: string;
  gender: string;
  notes?: string;
};

export async function createBeneficiary(payload: CreateBeneficiaryPayload) {
  const token = localStorage.getItem('token');
  const res = await fetch(`${API_BASE_URL}/api/beneficiaries`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { msg = JSON.parse(text)?.message || msg; } catch {}
    throw new Error(`Create failed (${res.status}): ${msg}`);
  }
  return JSON.parse(text);
}