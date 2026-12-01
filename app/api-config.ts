// Browser requests use the page's origin. public-proxy.mjs forwards /api/*
// to the backend, so LAN clients never connect to their own localhost.
export const API_BASE_URL = "";
