const API_BASE_URL =
  ((import.meta as any).env?.VITE_API_BASE_URL as string) || 'http://127.0.0.1:9000';

export async function logout() {
  const token = localStorage.getItem('token');
  try {
    await fetch(`${API_BASE_URL}/api/logout`, {
      method: 'POST',
      headers: {
        'Authorization': token ? `Bearer ${token}` : '',
        'Accept': 'application/json',
      },
    }).catch(() => {});
  } finally {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('isAuthenticated');
    // If using Vue Router, redirect after calling this
  }
}