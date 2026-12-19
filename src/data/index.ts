import type { Api } from './api';
import { createDemoApi } from './demo';
import { createSupabaseApi } from './supabase';

// Set these in .env (see .env.example) to switch from demo mode to the live backend.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const api: Api = url && anonKey ? createSupabaseApi(url, anonKey) : createDemoApi();
export * from './api';
export * from './types';
