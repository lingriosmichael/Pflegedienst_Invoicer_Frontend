/**
 * Application configuration and constants
 */

/**
 * API base URL for backend communication
 * Environment: Development uses localhost:8000
 */
export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

/**
 * Default port for dev server
 */
export const VITE_PORT = 5173;

/**
 * Application title
 */
export const APP_TITLE = "Pflegedienst Invoicer";

/**
 * Modal timeout for processing operations (in ms)
 */
export const PROCESSING_MODAL_TIMEOUT = 1500;

/**
 * Standard spacing unit (used in Material-UI sx props)
 */
export const SPACING_UNIT = 8;
