// 곧차례 매장 앱: 매장 호출 화면(웹)을 띄우고, 스캐너·문자 같은 휴대폰 기능을 연결한다.
// - Zebra 스캐너(DataWedge) → 웹의 window.onScanReceived(data, "ZEBRA")
// - HANIS SM530 등 블루투스 키보드(HID/HOG) 스캐너 → 웹 화면이 키 입력으로 직접 받음
// - 웹이 보낸 {type:"sms"} → 이 기기 요금제로 문자 발송(안드로이드, 자동 문자를 켠 기기만)
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, PermissionsAndroid, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useKeepAwake } from "expo-keep-awake";
import { WebView as RNWebView, type WebViewMessageEvent } from "react-native-webview";
import NextcallNative from "./modules/nextcall-native/src/NextcallNativeModule";

const STORE_URL = "https://nextcall-waiting.vercel.app/store";
const ORIGIN = "https://nextcall-waiting.vercel.app";
const APP_UA = `NextcallStoreApp/1.0 (${Platform.OS})`;
const BRAND = "#f05a2b";
// react-native-webview 타입이 최신 React 타입과 맞지 않아 컴포넌트 타입만 느슨하게 둠(동작에는 영향 없음)
type WebHandle = { injectJavaScript: (js: string) => void; goBack: () => void };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const WebView = RNWebView as unknown as React.ComponentType<any>;

export default function App() {
  useKeepAwake(); // 매장 화면은 꺼지지 않게
  const web = useRef<WebHandle>(null);
  const canBack = useRef(false);
  const [failed, setFailed] = useState(false);

  const toWeb = useCallback((js: string) => web.current?.injectJavaScript(`${js};true;`), []);
  const reply = useCallback((msg: object) => toWeb(`window.onAppMessage && window.onAppMessage(${JSON.stringify(msg)})`), [toWeb]);

  // Zebra 스캐너 연결
  useEffect(() => {
    if (Platform.OS !== "android") return;
    try {
      NextcallNative.setupDataWedge();
    } catch {}
    const sub = NextcallNative.addListener("onScan", (e) => {
      toWeb(`window.onScanReceived && window.onScanReceived(${JSON.stringify(e.data)}, "ZEBRA")`);
    });
    return () => sub.remove();
  }, [toWeb]);

  // 스캐너 연결 상태: 연결·끊김이 바뀔 때마다 웹 화면에 알림(웹은 window.__NEXTCALL_DEVICES__ 로도 확인)
  const sendDevices = useCallback(
    (d: object) => toWeb(`window.__NEXTCALL_DEVICES__=${JSON.stringify(d)};window.onAppDevices&&window.onAppDevices(window.__NEXTCALL_DEVICES__)`),
    [toWeb],
  );
  useEffect(() => {
    const sub = NextcallNative.addListener("onDevices", (e) => sendDevices(e));
    return () => sub.remove();
  }, [sendDevices]);

  // 카메라(QR 읽기) 권한: 처음 한 번 묻기
  useEffect(() => {
    if (Platform.OS === "android") PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).catch(() => {});
  }, []);

  // 안드로이드 뒤로 가기 = 웹 뒤로 가기
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canBack.current) {
        web.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  const onMessage = useCallback(
    async (e: WebViewMessageEvent) => {
      let m: { type?: string; phone?: string; text?: string; key?: string } = {};
      try {
        m = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      if (m.type === "devices") {
        try {
          return sendDevices(NextcallNative.getDevices());
        } catch {
          return;
        }
      }
      if (m.type === "smsPermission") {
        if (Platform.OS !== "android") return reply({ type: "smsPermission", granted: false, reason: "아이폰은 자동 문자를 지원하지 않아요" });
        const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS).catch(() => "denied");
        return reply({ type: "smsPermission", granted: r === PermissionsAndroid.RESULTS.GRANTED });
      }
      if (m.type === "sms" && m.phone && m.text) {
        try {
          if (Platform.OS !== "android") throw new Error("아이폰은 자동 문자를 보낼 수 없어요");
          const ok = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.SEND_SMS);
          if (!ok) throw new Error("문자 보내기 권한이 없어요");
          await NextcallNative.sendSms(m.phone, m.text);
          reply({ type: "smsResult", key: m.key, ok: true });
        } catch (err) {
          reply({ type: "smsResult", key: m.key, ok: false, error: (err as Error).message });
        }
      }
    },
    [reply],
  );

  // 우리 사이트·로그인 화면은 앱 안에서, 전화·문자·카카오톡 등은 휴대폰 앱으로
  const onNav = useCallback((req: { url: string }) => {
    const url = req.url;
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("about:") || url.startsWith("blob:") || url.startsWith("data:")) return true;
    if (url.startsWith("intent:")) {
      // 안드로이드 인텐트(예: 카카오톡 로그인): 앱이 있으면 열고, 없으면 대체 주소로
      const fallback = /S\.browser_fallback_url=([^;]+)/.exec(url)?.[1];
      const scheme = /scheme=([^;]+)/.exec(url)?.[1];
      const path = url.replace(/^intent:/, "").split("#Intent")[0];
      const target = scheme ? `${scheme}:${path}` : "";
      (target ? Linking.openURL(target) : Promise.reject())
        .catch(() => (fallback ? web.current?.injectJavaScript(`location.href=${JSON.stringify(decodeURIComponent(fallback))};true;`) : undefined));
      return false;
    }
    Linking.openURL(url).catch(() => {});
    return false;
  }, []);

  if (failed)
    return (
      <View style={s.center}>
        <Text style={s.title}>인터넷에 연결할 수 없어요</Text>
        <Text style={s.sub}>와이파이나 데이터 연결을 확인한 뒤 다시 시도해 주세요.</Text>
        <Pressable style={s.btn} onPress={() => setFailed(false)}>
          <Text style={s.btnText}>다시 시도</Text>
        </Pressable>
      </View>
    );

  return (
    <View style={s.root}>
      <StatusBar style="dark" />
      <WebView
        ref={web}
        source={{ uri: STORE_URL }}
        style={s.web}
        applicationNameForUserAgent={APP_UA}
        originWhitelist={["*"]}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        pullToRefreshEnabled
        setSupportMultipleWindows={false}
        startInLoadingState
        renderLoading={() => (
          <View style={s.center}>
            <ActivityIndicator color={BRAND} size="large" />
          </View>
        )}
        injectedJavaScriptBeforeContentLoaded={`window.__NEXTCALL_APP__=${JSON.stringify({ platform: Platform.OS, sms: Platform.OS === "android" })};true;`}
        onMessage={onMessage}
        onLoadEnd={() => {
          try {
            sendDevices(NextcallNative.getDevices());
          } catch {}
        }}
        onShouldStartLoadWithRequest={onNav}
        onNavigationStateChange={(n: { canGoBack: boolean; url: string }) => (canBack.current = n.canGoBack && n.url.startsWith(ORIGIN) && !n.url.endsWith("/store"))}
        onError={() => setFailed(true)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#f7f7f8" },
  web: { flex: 1, backgroundColor: "#f7f7f8" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#f7f7f8", gap: 10 },
  title: { fontSize: 18, fontWeight: "700", color: "#1d1d22" },
  sub: { fontSize: 14, color: "#6f6f76", textAlign: "center" },
  btn: { marginTop: 8, backgroundColor: BRAND, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 14 },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
