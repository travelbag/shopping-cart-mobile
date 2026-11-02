import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  BackHandler,
  Platform,
  Share,
  Linking,
  PermissionsAndroid,
} from "react-native";
import { WebView } from "react-native-webview";
import { useCallback, useEffect, useRef } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Keep splash screen visible until app is ready
SplashScreen.preventAutoHideAsync().catch(() => {});

function isConnectionError(errorCode, errorDesc) {
  const description = String(errorDesc || "").toUpperCase();
  if (
    description.includes("ERR_INTERNET_DISCONNECTED") ||
    description.includes("ERR_NETWORK") ||
    description.includes("ERR_NAME_NOT_RESOLVED") ||
    description.includes("ERR_ADDRESS_UNREACHABLE") ||
    description.includes("ERR_CONNECTION") ||
    description.includes("ERR_TIMED_OUT") ||
    description.includes("ERR_NAME_RESOLUTION") ||
    description.includes("OFFLINE")
  ) {
    return true;
  }

  const code = Number(errorCode);
  // Android WebView: host lookup, connect, I/O, timeout.
  if (code === -2 || code === -6 || code === -7 || code === -8) return true;
  // iOS NSURLError: offline, timeout, DNS, connect, connection lost, data not allowed.
  if (
    code === -1009 ||
    code === -1001 ||
    code === -1003 ||
    code === -1004 ||
    code === -1005 ||
    code === -1006 ||
    code === -1020
  ) {
    return true;
  }
  return false;
}

async function ensureMicrophonePermission() {
  if (Platform.OS !== "android") {
    // iOS prompts via NSMicrophoneUsageDescription when WebView requests mic.
    return true;
  }

  try {
    const existing = await PermissionsAndroid.check(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
    );
    if (existing) return true;

    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: "Microphone permission",
        message:
          "LittleKart needs microphone access so you can search products by voice.",
        buttonPositive: "Allow",
        buttonNegative: "Deny",
      }
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch (error) {
    console.warn("Microphone permission request failed:", error);
    return false;
  }
}

export default function App() {
  const webviewRef = useRef(null);
  const navStateRef = useRef({ canGoBack: false, url: "" });

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  const insets = useSafeAreaInsets();
  const USE_LOCAL_WEB_URL = false;
  const PROD_WEB_URL = "https://www.littlekart.com";
  const LOCAL_WEB_URL = Platform.select({
    android: "http://192.168.1.4:3000",
    ios: "http://192.168.1.199:3000",
    default: "http://192.168.1.4:3000",
  });
  // Dynamic cache-buster generated once per app launch.
  const WEB_RELEASE_VERSION = useRef(`${Date.now()}`).current;

  const appendReleaseVersion = (url, version) => {
    if (!version) return url;
    const [base, hash = ""] = url.split("#");
    const separator = base.includes("?") ? "&" : "?";
    return `${base}${separator}v=${encodeURIComponent(version)}${
      hash ? `#${hash}` : ""
    }`;
  };

  const baseWebUrl = USE_LOCAL_WEB_URL ? LOCAL_WEB_URL : PROD_WEB_URL;
  // Keep cache-busting for production web deploys.
  const webUrl = USE_LOCAL_WEB_URL
    ? baseWebUrl
    : appendReleaseVersion(baseWebUrl, WEB_RELEASE_VERSION);
  const webviewInjectedJavaScript =
    USE_LOCAL_WEB_URL || __DEV__
      ? `
          (function () {
            var modalSelectors = [
              '[role="dialog"]',
              '.modal.show',
              '.modal.open',
              '.ReactModal__Overlay--after-open',
              '.MuiModal-root',
              '.chakra-modal__content-container',
              '[data-state="open"][data-dialog-content]',
              '.razorpay-container',
              '.razorpay-checkout-frame',
              '.razorpay-backdrop',
              'iframe[src*="razorpay"]',
              'iframe[src*="checkout"]',
              '[class*="razorpay"]',
              '[id*="razorpay"]'
            ];
            var lockClasses = [
              'modal-open',
              'overflow-hidden',
              'no-scroll',
              'scroll-lock',
              'lock-scroll'
            ];
            var backdropSelectors = [
              '.modal-backdrop',
              '.MuiBackdrop-root',
              '.chakra-modal__overlay',
              '.ReactModal__Overlay',
              '[data-radix-portal] > [data-state="closed"]',
              '[data-state="closed"][role="dialog"]'
            ];

            function hasOpenModal() {
              return modalSelectors.some(function (selector) {
                return Array.prototype.some.call(
                  document.querySelectorAll(selector),
                  function (el) {
                    var style = window.getComputedStyle(el);
                    var rect = el.getBoundingClientRect();
                    var ariaHidden = el.getAttribute('aria-hidden') === 'true';
                    var isClosedState = el.getAttribute('data-state') === 'closed';
                    var hiddenByStyle =
                      style.display === 'none' ||
                      style.visibility === 'hidden' ||
                      style.opacity === '0' ||
                      style.pointerEvents === 'none';
                    var hasSize = rect.width > 0 && rect.height > 0;
                    return !ariaHidden && !isClosedState && !hiddenByStyle && hasSize;
                  }
                );
              });
            }

            function resetStyle(el, key) {
              if (!el) return;
              el.style[key] = '';
            }

            function forceEnableScroll(html, body) {
              // Removed forced overflow styles - they break position:sticky
              if (!html || !body) return;
              html.style.setProperty('touch-action', 'auto', 'important');
              body.style.setProperty('touch-action', 'auto', 'important');
              body.style.setProperty('-webkit-overflow-scrolling', 'touch', 'important');
            }

            // Last-resort protection: if modal is not open, do not allow
            // stale listeners to block scroll via preventDefault on touchmove.
            (function patchPreventDefaultForScrollLock() {
              if (window.__rnPreventDefaultPatched) return;
              window.__rnPreventDefaultPatched = true;
              var originalPreventDefault = Event.prototype.preventDefault;
              Event.prototype.preventDefault = function () {
                var type = this && this.type;
                if ((type === 'touchmove' || type === 'wheel') && !hasOpenModal()) {
                  return;
                }
                return originalPreventDefault.apply(this, arguments);
              };
            })();

            function unlockScrollIfSafe() {
              if (hasOpenModal()) return;
              var html = document.documentElement;
              var body = document.body;
              if (!body || !html) return;

              // Only reset touch-action, preserve overflow for sticky positioning
              resetStyle(html, 'touchAction');
              resetStyle(body, 'touchAction');
              forceEnableScroll(html, body);
              lockClasses.forEach(function (name) {
                html.classList.remove(name);
                body.classList.remove(name);
              });

              backdropSelectors.forEach(function (selector) {
                document.querySelectorAll(selector).forEach(function (el) {
                  var style = window.getComputedStyle(el);
                  var isClosed =
                    el.getAttribute('data-state') === 'closed' ||
                    el.getAttribute('aria-hidden') === 'true' ||
                    style.display === 'none' ||
                    style.visibility === 'hidden' ||
                    style.opacity === '0';
                  if (isClosed) {
                    el.style.pointerEvents = 'none';
                    el.style.display = 'none';
                  }
                });
              });

              // If a full-screen transparent layer is still catching touches, disable it.
              // But NEVER touch payment-related elements (Razorpay, PayU, Paytm, etc.)
              var allEls = document.body.querySelectorAll('*');
              for (var i = 0; i < allEls.length; i++) {
                var el = allEls[i];
                var style = window.getComputedStyle(el);
                if (style.pointerEvents === 'none') continue;
                if (style.position !== 'fixed' && style.position !== 'absolute') continue;
                
                // Skip payment gateway elements
                var elStr = (el.className || '') + (el.id || '') + (el.src || '');
                var isPaymentEl = /razorpay|payu|paytm|checkout|payment/i.test(elStr);
                if (isPaymentEl) continue;
                if (el.tagName === 'IFRAME') continue;
                
                var rect = el.getBoundingClientRect();
                var coversScreen =
                  rect.width >= window.innerWidth * 0.95 &&
                  rect.height >= window.innerHeight * 0.95;
                var visuallyHidden =
                  style.opacity === '0' ||
                  style.visibility === 'hidden' ||
                  style.backgroundColor === 'rgba(0, 0, 0, 0)';
                if (coversScreen && visuallyHidden) {
                  el.style.pointerEvents = 'none';
                }
              }

              // Wake up layout/touch handling after modal teardown.
              window.dispatchEvent(new Event('resize'));
              window.dispatchEvent(new Event('scroll'));
            }

            var scheduled = null;
            function scheduleUnlock() {
              if (scheduled) clearTimeout(scheduled);
              scheduled = setTimeout(unlockScrollIfSafe, 120);
            }

            document.addEventListener('click', scheduleUnlock, true);
            document.addEventListener('touchend', scheduleUnlock, true);
            document.addEventListener('touchstart', scheduleUnlock, true);
            window.addEventListener('popstate', scheduleUnlock);
            window.addEventListener('hashchange', scheduleUnlock);

            var observer = new MutationObserver(scheduleUnlock);
            observer.observe(document.documentElement, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ['class', 'style', 'aria-hidden']
            });

            scheduleUnlock();
            setInterval(unlockScrollIfSafe, 1200);
          })();
          true;
        `
      : undefined;

  /* ===============================
     ANDROID BACK BUTTON HANDLING
  ================================ */
  const normalizeUrl = (url) => {
    if (!url) return "";
    try {
      const parsed = new URL(url);
      const path = parsed.pathname.replace(/\/+$/, "");
      return `${parsed.origin}${path}`;
    } catch (_) {
      return url.replace(/\/+$/, "");
    }
  };

  const isHomeUrl = (url) => {
    return normalizeUrl(url) === normalizeUrl(webUrl);
  };

  const onMessage = useCallback(async (event) => {
    try {
      const data = JSON.parse(event?.nativeEvent?.data ?? "{}");

      if (data?.type === "SHARE_APP" || data?.type === "SHARE_REFERRAL") {
        const { title, text, url } = data?.payload || {};
        const message = text || url || "";
        await Share.share(
          Platform.OS === "ios" && url
            ? { title: title || "Littlekart", message, url }
            : { title: title || "Littlekart", message }
        );
        return;
      }

      // Web page is about to use getUserMedia / voice search.
      if (data?.type === "REQUEST_MICROPHONE_PERMISSION") {
        const granted = await ensureMicrophonePermission();
        const payload = JSON.stringify({
          type: "MICROPHONE_PERMISSION_RESULT",
          granted,
        });
        webviewRef.current?.injectJavaScript?.(
          `window.dispatchEvent(new MessageEvent('message', { data: ${JSON.stringify(
            payload
          )} })); true;`
        );
      }
    } catch (_) {
      // Ignore malformed bridge messages
    }
  }, []);

  const handleShouldStartLoadWithRequest = (request) => {
    const url = request.url;

    // Handle external app URLs (phone, email, messaging, payments)
    const externalSchemes = [
      "tel:",
      "mailto:",
      "whatsapp:",
      "upi:",
      "phonepe:",
      "paytm:",
      "gpay:",
      "tez:",
      "bhim:",
      "credpay:",
      "amazonpay:",
      "intent:",
    ];

    const isExternalUrl = externalSchemes.some(scheme => url.startsWith(scheme));

    if (isExternalUrl) {
      Linking.openURL(url).catch(err => {
        console.warn("Failed to open URL:", url, err);
      });
      return false; // Prevent WebView from loading
    }

    // Allow all http/https URLs
    if (url.startsWith("http://") || url.startsWith("https://")) {
      return true;
    }

    // For any other schemes, try to open externally
    Linking.canOpenURL(url).then(supported => {
      if (supported) {
        Linking.openURL(url).catch(err => {
          console.warn("Failed to open URL:", url, err);
        });
      }
    });

    return false;
  };

  useEffect(() => {
    // Ask early so the first voice-search tap is not blocked.
    ensureMicrophonePermission();
  }, []);

  useEffect(() => {
    const onBackPress = () => {
      if (Platform.OS !== "android") return false;

      const { canGoBack, url } = navStateRef.current;
      if (!canGoBack || isHomeUrl(url)) {
        BackHandler.exitApp();
        return true;
      }

      if (webviewRef.current) {
        webviewRef.current.goBack();
        return true;
      }
      return false;
    };

    const sub = BackHandler.addEventListener("hardwareBackPress", onBackPress);
    return () => sub.remove();
  }, [webUrl]);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={Platform.OS === "ios" ? ["top", "bottom"] : ["top"]}
    >
      {/* Status bar height respected */}
      <StatusBar style="dark" />

      <WebView
        ref={webviewRef}
        source={{ uri: webUrl }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={["*"]}
        mixedContentMode="always"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        // Required for getUserMedia / voice search inside the WebView.
        mediaCapturePermissionGrantType="grant"
        allowsBackForwardNavigationGestures
        // iOS scroll performance optimizations
        scrollEnabled={true}
        bounces={true}
        // "normal" is iOS-only. Android's new architecture expects a number
        // and crashes with ClassCastException if it receives the string.
        decelerationRate={Platform.OS === "ios" ? "normal" : 0.998}
        showsVerticalScrollIndicator={true}
        showsHorizontalScrollIndicator={false}
        directionalLockEnabled={true}
        // Android performance
        androidLayerType="hardware"
        overScrollMode="always"
        nestedScrollEnabled={true}
        setBuiltInZoomControls={false}
        setSupportZoom={false}
        textZoom={100}
        // Better caching
        cacheEnabled={true}
        cacheMode="LOAD_DEFAULT"
        // Pull to refresh (optional - uncomment if you want it)
        // pullToRefreshEnabled={true}
        // Inject CSS for smoother scrolling
        injectedJavaScriptBeforeContentLoaded={`
          (function() {
            var style = document.createElement('style');
            style.textContent = 'html,body{-webkit-overflow-scrolling:touch!important;overscroll-behavior:contain}*{-webkit-tap-highlight-color:transparent}';
            document.head.appendChild(style);
          })();
          true;
        `}
        injectedJavaScript={webviewInjectedJavaScript}
        onShouldStartLoadWithRequest={handleShouldStartLoadWithRequest}
        onNavigationStateChange={(navState) => {
          navStateRef.current = {
            canGoBack: navState.canGoBack,
            url: navState.url,
          };
        }}
        onMessage={onMessage}
        onError={(e) => {
          console.log("ERROR:", e.nativeEvent);
        }}
        renderError={(errorDomain, errorCode, errorDesc) => {
          const offline = isConnectionError(errorCode, errorDesc);
          return (
            <View style={styles.errorScreen}>
              <Text style={styles.errorTitle}>
                {offline ? "No internet connection" : "Couldn't open Littlekart"}
              </Text>
              <Text style={styles.errorMessage}>
                {offline
                  ? "Please check your Wi-Fi or mobile data and try again."
                  : "Something went wrong while opening the app. Please try again."}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try again"
                onPress={() => {
                  webviewRef.current?.reload();
                }}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.retryButtonPressed,
                ]}
              >
                <Text style={styles.retryButtonText}>Try again</Text>
              </Pressable>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

/* ===============================
   STYLES
================================ */
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#fff",
  },
  webview: {
    flex: 1
  },
  errorScreen: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 15,
    lineHeight: 22,
    color: "#4B5563",
    textAlign: "center",
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: "#017A22",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 28,
    minWidth: 140,
    alignItems: "center",
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});
