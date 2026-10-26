import axios from'axios';
import { 
  JWT_TOKEN_STORAGE_KEY, 
  LEGACY_JWT_TOKEN_STORAGE_KEY,
  API_KEY_STORAGE_KEY, 
  LEGACY_API_KEY_STORAGE_KEY,
  USER_INFO_STORAGE_KEY, 
  LEGACY_USER_INFO_STORAGE_KEY,
  TOKEN_EXPIRY_STORAGE_KEY,
  LEGACY_TOKEN_EXPIRY_STORAGE_KEY
} from '../utils/constants';


import { isDemoMode, handleDemoRequest } from './demoAdapter';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8080/api/v1',
  timeout: 60000,
 headers: {
'Content-Type':'application/json',
 },
});

// Configure adapter: If running in demo mode (e.g. Vercel deployment), route through mock engine
const standardAdapter = axios.getAdapter(axios.defaults.adapter);
api.defaults.adapter = async (config) => {
  if (isDemoMode()) {
    return handleDemoRequest(config);
  }
  return standardAdapter(config);
};

// Dispatch a custom event so AuthContext (inside the React tree) can handle
// logout and navigate via React Router, avoiding the back-button breakage that
// window.location.href causes (bypasses React Router history).
const dispatchAuthExpired = () => {
  window.dispatchEvent(new Event('isislab:auth-expired'));
  window.dispatchEvent(new Event('opensylab:auth-expired'));
};

// Add JWT Bearer token interceptor
api.interceptors.request.use((config) => {
 // Normalize URL to prevent duplicate /api/v1 prefixes if caller included it
 if (config.url) {
   config.url = config.url.replace(/^(\/?api\/v1)+/, '') || '/';
   if (!config.url.startsWith('/')) {
     config.url = '/' + config.url;
   }
 }

 // The login request must never be blocked by a stale/expired token lingering
 // in localStorage (e.g. from another tab) — it carries no auth of its own.
 if ((config.url ?? '').includes('/auth/login') || (config.url ?? '').includes('/system/license')) {
   const hasToken = localStorage.getItem(JWT_TOKEN_STORAGE_KEY) || localStorage.getItem(LEGACY_JWT_TOKEN_STORAGE_KEY);
   if (!hasToken) {
     return config;
   }
 }
 // Try JWT token first
 const jwtToken = localStorage.getItem(JWT_TOKEN_STORAGE_KEY) || localStorage.getItem(LEGACY_JWT_TOKEN_STORAGE_KEY);
 if (jwtToken) {
 const _expiry = localStorage.getItem(TOKEN_EXPIRY_STORAGE_KEY) || localStorage.getItem(LEGACY_TOKEN_EXPIRY_STORAGE_KEY);
 let _isExpired = false;
 if (_expiry) {
   const parsed = parseInt(_expiry, 10);
   _isExpired = !isNaN(parsed) && Date.now() >= parsed;
 } else {
   try {
     const parts = jwtToken.split('.');
     if (parts.length === 3) {
       const payload = JSON.parse(atob(parts[1]));
       if (typeof payload.exp === 'number') {
         _isExpired = Date.now() >= payload.exp * 1000;
       }
     }
   } catch {
     _isExpired = false;
   }
 }
 if (_isExpired) {
 localStorage.removeItem(JWT_TOKEN_STORAGE_KEY);
 localStorage.removeItem(LEGACY_JWT_TOKEN_STORAGE_KEY);
 localStorage.removeItem(USER_INFO_STORAGE_KEY);
 localStorage.removeItem(LEGACY_USER_INFO_STORAGE_KEY);
 localStorage.removeItem(TOKEN_EXPIRY_STORAGE_KEY);
 localStorage.removeItem(LEGACY_TOKEN_EXPIRY_STORAGE_KEY);
 localStorage.removeItem(API_KEY_STORAGE_KEY);
 localStorage.removeItem(LEGACY_API_KEY_STORAGE_KEY);
 dispatchAuthExpired();
 return Promise.reject(new Error('Token expired'));
 }
 config.headers['Authorization'] = `Bearer ${jwtToken}`;
 return config;
 }

 // Fall back to API-Key for backward compatibility
 const apiKey = localStorage.getItem(API_KEY_STORAGE_KEY) || localStorage.getItem(LEGACY_API_KEY_STORAGE_KEY);
 if (apiKey) {
 config.headers['X-API-Key'] = apiKey;
 }

 return config;
});

// Add response interceptor for error handling
api.interceptors.response.use(
 (response) => response,
 (error) => {
 const status = error.response?.status;
 // Only 401 signals a truly expired/invalid token — clear the session.
 // 403 means the token is valid but the role is insufficient (RBAC denial);
 // logging out on 403 would boot authenticated VIEWER/CUSTOM users.
 const isPublicAuth = (error.config?.url ??'').includes('/auth/login') || (error.config?.url ??'').includes('/system/license');
 if (status === 401 && !isPublicAuth) {
 // Session expired — clear auth and signal React to navigate.
 localStorage.removeItem(JWT_TOKEN_STORAGE_KEY);
 localStorage.removeItem(LEGACY_JWT_TOKEN_STORAGE_KEY);
 localStorage.removeItem(USER_INFO_STORAGE_KEY);
 localStorage.removeItem(LEGACY_USER_INFO_STORAGE_KEY);
 localStorage.removeItem(TOKEN_EXPIRY_STORAGE_KEY);
 localStorage.removeItem(LEGACY_TOKEN_EXPIRY_STORAGE_KEY);
 localStorage.removeItem(API_KEY_STORAGE_KEY);
 localStorage.removeItem(LEGACY_API_KEY_STORAGE_KEY);
 dispatchAuthExpired();
 }
 return Promise.reject(error);
 }
);

export { api };
export default api;
