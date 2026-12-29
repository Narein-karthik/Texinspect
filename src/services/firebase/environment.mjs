// Shared by Vite and the disposable staging test. Only public web fields
// are returned. No production settings are needed for an isolated staging run.
const required = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];

function productionConfig(value) {
  try {
    const config = JSON.parse(value);
    if (!required.every(key => typeof config[key] === 'string' && config[key].trim())) throw new Error();
    const fields = [...required, 'measurementId', 'databaseURL', 'firestoreDatabaseId'];
    return Object.fromEntries(fields.filter(k => typeof config[k] === 'string').map(k => [k, config[k]]));
  } catch {
    throw new Error('Set VITE_FIREBASE_CONFIG to the public Firebase web app JSON.');
  }
}

export function selectFirebaseConfig(mode, env) {
  if (mode !== 'staging') return productionConfig(env.VITE_FIREBASE_CONFIG);
  const config = {
    apiKey: env.VITE_STAGING_FIREBASE_API_KEY,
    authDomain: env.VITE_STAGING_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_STAGING_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_STAGING_FIREBASE_STORAGE_BUCKET || undefined,
    messagingSenderId: env.VITE_STAGING_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_STAGING_FIREBASE_APP_ID,
  };
  if (!required.filter(key => key !== 'storageBucket').every(key => typeof config[key] === 'string' && config[key].trim())) {
    throw new Error('Complete staging Firebase configuration is required. No production fallback.');
  }
  const production = env.VITE_FIREBASE_CONFIG ? productionConfig(env.VITE_FIREBASE_CONFIG) : null;
  const id = config.projectId;
  if (id !== 'texinspect-staging' || config.messagingSenderId !== '18206130204'
    || !config.appId.startsWith('1:18206130204:web:')
    || config.authDomain !== id + '.firebaseapp.com'
    || (config.storageBucket && ![id + '.firebasestorage.app', id + '.appspot.com'].includes(config.storageBucket))
    || (production && required.some(key => config[key] === production[key]))) {
    throw new Error('Staging requires a separate Firebase project, matching domain and bucket.');
  }
  return config;
}
