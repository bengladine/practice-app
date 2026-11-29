// The app's name, in one place. Also change it in index.html (<title>, apple-mobile-web-app-title) and
// manifest.webmanifest (name, short_name): those can't read this file.
// Not the name: storage keys ("gitaar-…" in localStorage, the cache), the Firestore folders (gitaar/<uid>) and
// the invite links stay as they are, or existing data and installs would be lost.
const APP_NAME = "Oefenen";          // working name until the real one is chosen
const APP_ICON = "🎵";
const APP_TITLE = APP_NAME + " · gitaar & drums";   // browser tab on the list

export { APP_ICON, APP_NAME, APP_TITLE };
