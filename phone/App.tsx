import * as Linking from "expo-linking";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { pageOf } from "./links.ts";
import { PhoneSheets } from "./modules/sheets";

// The site, full screen, and what a page can't do by itself in an app: open the links that iOS hands over, show a file, and print (web/src/phone.ts).
// Everything else is the site's, so a change there is in the app without a new build.

const WEB = (process.env.EXPO_PUBLIC_WEB_URL ?? "https://wanderment.frankiesimms.com").replace(/\/+$/, "");
const ours = (url: string) => url === WEB || url.startsWith(`${WEB}/`);
/** Another site, a map, a phone number or the calendar, in its own app. */
const open = (url: string) => void Linking.openURL(url).catch(() => Alert.alert("Couldn't open that link", url));

/** The site's own page colors, light and dark (web/src/styles.css). */
const GROUND = { light: "#ffffff", dark: "#0e1b21" }, INK = { light: "#13262d", dark: "#eef4f5" };

/** What the site says. `up` is that it's there to be told things. `trouble` is something to say when there's no page of its own to say it on. */
interface Asked { up?: true; file?: { name: string; data: string }; print?: string; trouble?: { title: string; why: string } }

void SplashScreen.preventAutoHideAsync();

export function App() {
  const web = useRef<WebView<object>>(null);
  const [first, setFirst] = useState<string | null>(null);
  /** Whether there's a page to tell. The page says so itself, because iOS counts every step from one page to another in it as a load that's starting. */
  const up = useRef(false);
  /** A link that came when there wasn't one. */
  const late = useRef<string | null>(null);
  const scheme = useColorScheme() === "dark" ? "dark" : "light";

  useEffect(() => {
    const heard = Linking.addEventListener("url", ({ url }) => {
      const page = pageOf(url, WEB);
      if (!page) return;
      if (up.current) return go(page);
      // Loaded, in case nothing else is about to be, and said again once the page is up, in case something else was.
      late.current = page;
      setFirst(page);
    });
    // The link that started the app, or one that came while it was starting, before anything was listening.
    setFirst((page) => page ?? pageOf(Linking.getLinkingURL(), WEB) ?? "/");
    return () => heard.remove();
  }, []);

  /** The site goes there itself, so it can ask first about what isn't saved. */
  const go = (page: string) => web.current?.injectJavaScript(`dispatchEvent(new CustomEvent("wanderment-open", { detail: ${JSON.stringify(page.slice(2))} })); true;`);
  const again = () => { up.current = false; web.current?.reload(); };

  const onMessage = async ({ nativeEvent: { url, data } }: WebViewMessageEvent) => {
    if (!ours(url)) return;
    const asked = JSON.parse(data) as Asked;
    if (asked.up) {
      up.current = true;
      if (late.current) go(late.current);
      late.current = null;
      return;
    }
    if (asked.trouble) return Alert.alert(asked.trouble.title, asked.trouble.why);
    try {
      if (asked.file) await PhoneSheets.show(asked.file.name, asked.file.data);
      else if (asked.print !== undefined) await PhoneSheets.print(asked.print);
    } catch (e) {
      Alert.alert(asked.file ? "Couldn't open that file" : "Couldn't print that", `Try again in a moment.\n\n(${e instanceof Error ? e.message : String(e)})`);
    }
  };

  return (
    <View style={[styles.all, { backgroundColor: GROUND[scheme] }]}>
      {first !== null && (
        // Without the <object>, its types refuse every prop.
        <WebView<object>
          ref={web}
          source={{ uri: WEB + first }}
          style={{ backgroundColor: GROUND[scheme] }}
          onMessage={onMessage}
          // What opens the trip with no signal is the site's service worker, which iOS runs in an app only for the site named in app.json
          // (WKAppBoundDomains), and only with this on. Then nothing else can load in here, which nothing does.
          limitsNavigationsToAppBoundDomains
          // Every address comes to onShouldStartLoadWithRequest. One that isn't listed here is opened only if iOS was told its scheme ahead of time.
          originWhitelist={["*"]}
          onLoadEnd={() => void SplashScreen.hideAsync()}
          // The site leaves room for the notch and the home bar itself.
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          allowsBackForwardNavigationGestures
          // iOS can take the page out of memory while the app is in the background, which leaves it blank.
          onContentProcessDidTerminate={again}
          onShouldStartLoadWithRequest={(r) => {
            if (ours(r.url) || r.isTopFrame === false || r.url === "about:blank") return true;
            open(r.url);
            return false;
          }}
          onOpenWindow={({ nativeEvent }) => open(nativeEvent.targetUrl)}
          renderError={() => (
            <View style={[styles.all, styles.error, { backgroundColor: GROUND[scheme] }]}>
              <Text style={[styles.words, { color: INK[scheme] }]}>Couldn't open Wanderment. Check your internet connection, then try again.</Text>
              <Pressable accessibilityRole="button" style={styles.button} onPress={again}>
                <Text style={styles.label}>Try again</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1 },
  error: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 24, padding: 32 },
  words: { fontSize: 18, lineHeight: 26, textAlign: "center" },
  button: { backgroundColor: "#f5bd1f", borderRadius: 26, minHeight: 52, justifyContent: "center", paddingHorizontal: 28 },
  label: { color: "#13262d", fontSize: 18, fontWeight: "700" },
});
