const API_URL =
  import.meta.env?.VITE_API_URL ||
  "http://localhost:5001/api";

async function apiRequest(path, token, options = {}) {
  if (!token) {
    throw new Error("Admin login required");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers
    }
  });

  const data = await response.json();

  if (!response.ok) {
    const details = Object.entries(
      data.errors?.fieldErrors || {}
    ).flatMap(([field, messages]) =>
      (Array.isArray(messages) ? messages : [messages])
        .filter(Boolean)
        .map(message => `${field}: ${message}`)
    );

    const formErrors = Array.isArray(data.errors?.formErrors)
      ? data.errors.formErrors
      : [];

    const error = new Error(
      [
        data.message || `Request failed (${response.status})`,
        ...details,
        ...formErrors
      ].join(" | ")
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

export const productApi = {
  list(token) {
    return apiRequest("/admin/products", token);
  },

  create(token, product) {
    return apiRequest("/admin/products", token, {
      method: "POST",
      body: JSON.stringify(product)
    });
  },

  update(token, id, product, version) {
    return apiRequest(`/admin/products/${id}`, token, {
      method: "PATCH",
      headers: {
        "If-Match": String(version)
      },
      body: JSON.stringify(product)
    });
  },

  listReconciliation(token, page = 1) {
    return apiRequest(
      `/admin/products/reconciliation?page=${page}`,
      token
    );
  },

  resolveReconciliation(token, id, payload) {
    return apiRequest(
      `/admin/products/reconciliation/${id}/resolve`,
      token,
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
  },

  archive(token, id) {
    return apiRequest(`/admin/products/${id}`, token, {
      method: "DELETE"
    });
  }
};
