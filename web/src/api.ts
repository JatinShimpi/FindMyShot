const key = (slug: string) => `auth_${slug}`;

export const saveSession = (slug: string, token: string) => sessionStorage.setItem(key(slug), token);

/** fetch() for one album: adds the passcode session and turns errors into messages. */
export async function albumFetch(slug: string, path = '', init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = sessionStorage.getItem(key(slug));
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`/api/events/${slug}${path}`, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
