import { createSlice } from '@reduxjs/toolkit';

const STORAGE_KEY = 'siteSettings';

const loadFromStorage = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const saveToStorage = (settings) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage quota exceeded — silently ignore
  }
};

const defaults = {
  siteName: 'Neuvera Hotel Systems',
  logoUrl: null, // null → use the bundled logo.png fallback
  aiChatbotEnabled: false,
  onlinePaymentEnabled: false,
};

const storedSettings = loadFromStorage();
const legacyDefaultNames = ['AV Hotel', 'AV Hotels', 'Arth Hotel', 'Arth.AI', 'Neuvera'];
const initialSiteName = (!storedSettings?.siteName || legacyDefaultNames.includes(storedSettings.siteName))
  ? defaults.siteName
  : storedSettings.siteName;

const initialState = {
  siteName: initialSiteName,
  logoUrl: storedSettings?.logoUrl ?? defaults.logoUrl,
  aiChatbotEnabled: Boolean(storedSettings?.aiChatbotEnabled),
  onlinePaymentEnabled: Boolean(storedSettings?.onlinePaymentEnabled),
};

const siteSettingsSlice = createSlice({
  name: 'siteSettings',
  initialState,
  reducers: {
    updateSiteSettings(state, action) {
      const { siteName, logoUrl, aiChatbotEnabled, onlinePaymentEnabled } = action.payload;

      if (siteName !== undefined) state.siteName = siteName;
      if (logoUrl !== undefined) state.logoUrl = logoUrl;
      if (aiChatbotEnabled !== undefined) state.aiChatbotEnabled = Boolean(aiChatbotEnabled);
      if (onlinePaymentEnabled !== undefined) state.onlinePaymentEnabled = Boolean(onlinePaymentEnabled);

      saveToStorage({
        siteName: state.siteName,
        logoUrl: state.logoUrl,
        aiChatbotEnabled: state.aiChatbotEnabled,
        onlinePaymentEnabled: state.onlinePaymentEnabled,
      });
    },
    resetSiteSettings(state) {
      state.siteName = defaults.siteName;
      state.logoUrl = defaults.logoUrl;
      state.aiChatbotEnabled = defaults.aiChatbotEnabled;
      state.onlinePaymentEnabled = defaults.onlinePaymentEnabled;
      localStorage.removeItem(STORAGE_KEY);
    },
  },
});

export const { updateSiteSettings, resetSiteSettings } = siteSettingsSlice.actions;
export default siteSettingsSlice.reducer;
