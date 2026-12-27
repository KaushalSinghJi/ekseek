// Builds without the Supabase settings run in demo mode. They install as a separate
// "EkSeEk Demo" app, so the demo and the live app can sit side by side on one phone.
module.exports = ({ config }) => {
  const live = !!(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  if (live) return config;
  return {
    ...config,
    name: 'EkSeEk Demo',
    android: { ...config.android, package: `${config.android.package}.demo` },
    ios: { ...config.ios, bundleIdentifier: `${config.ios.bundleIdentifier}.demo` },
  };
};
