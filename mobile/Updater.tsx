// 안드로이드 앱 자동 업데이트
// - 앱을 켤 때·다시 열 때(6시간마다) GitHub Release 'android-latest' 의 version.json 을 확인
// - 새 버전이면 안내 → 앱 안에서 설치 파일을 내려받고 → 안드로이드 설치 화면을 띄움
//   (직접 배포 앱은 보안상 마지막 '설치' 버튼만 사람이 눌러야 함)
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as Application from "expo-application";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";

const BASE = "https://github.com/jeong-jihyun/store-waiting-qr-call-service/releases/download/android-latest";
const VERSION_URL = `${BASE}/version.json`;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const BRAND = "#f05a2b";

type Latest = { build: number; version: string; url: string; notes?: string };
type Phase = "idle" | "ask" | "download" | "install" | "error";

export function Updater() {
  const [latest, setLatest] = useState<Latest | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState("");
  const lastCheck = useRef(0);
  const skipped = useRef(0); // '나중에'를 누른 빌드는 다음 실행 때까지 다시 묻지 않음
  const current = Number(Application.nativeBuildVersion || 0);

  const check = useCallback(async () => {
    if (Platform.OS !== "android" || Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
    lastCheck.current = Date.now();
    try {
      const r = await fetch(`${VERSION_URL}?t=${Date.now()}`, { headers: { "cache-control": "no-cache" } });
      if (!r.ok) return;
      const v = (await r.json()) as Latest;
      if (v.build > current && v.build !== skipped.current) {
        setLatest(v);
        setPhase("ask");
      }
    } catch {
      // 인터넷이 없으면 다음에 다시 확인
    }
  }, [current]);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener("change", (s) => s === "active" && check());
    return () => sub.remove();
  }, [check]);

  const update = async () => {
    if (!latest) return;
    setPhase("download");
    setPct(0);
    try {
      const file = `${FileSystem.cacheDirectory}nextcall-store-${latest.build}.apk`;
      await FileSystem.deleteAsync(file, { idempotent: true });
      const task = FileSystem.createDownloadResumable(latest.url, file, {}, (p) => {
        if (p.totalBytesExpectedToWrite > 0) setPct(Math.round((p.totalBytesWritten / p.totalBytesExpectedToWrite) * 100));
      });
      const res = await task.downloadAsync();
      if (!res || res.status !== 200) throw new Error("설치 파일을 내려받지 못했어요");
      setPhase("install");
      const uri = await FileSystem.getContentUriAsync(res.uri);
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: uri,
        type: "application/vnd.android.package-archive",
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
      });
      setPhase("ask"); // 설치를 취소하고 돌아온 경우 다시 누를 수 있게
    } catch (e) {
      setErr((e as Error).message || "업데이트하지 못했어요");
      setPhase("error");
    }
  };

  if (phase === "idle" || !latest) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => { if (phase !== "download") setPhase("idle"); }}>
      <View style={s.backdrop}>
        <View style={s.box}>
          <Text style={s.title}>새 버전이 있어요</Text>
          <Text style={s.sub}>
            지금 {Application.nativeApplicationVersion ?? "-"} → 새 버전 {latest.version}
            {latest.notes ? `\n${latest.notes}` : ""}
          </Text>
          {phase === "download" && (
            <>
              <View style={s.bar}>
                <View style={[s.fill, { width: `${pct}%` }]} />
              </View>
              <Text style={s.sub}>내려받는 중 {pct}%</Text>
            </>
          )}
          {phase === "install" && <Text style={s.sub}>설치 화면에서 &apos;업데이트&apos;(또는 &apos;설치&apos;)를 눌러 주세요.</Text>}
          {phase === "error" && <Text style={[s.sub, { color: "#c0392b" }]}>{err}</Text>}
          {(phase === "ask" || phase === "error") && (
            <View style={s.row}>
              <Pressable
                style={[s.btn, s.ghost]}
                onPress={() => {
                  skipped.current = latest.build;
                  setPhase("idle");
                }}
              >
                <Text style={s.ghostText}>나중에</Text>
              </Pressable>
              <Pressable style={s.btn} onPress={update}>
                <Text style={s.btnText}>{phase === "error" ? "다시 시도" : "지금 업데이트"}</Text>
              </Pressable>
            </View>
          )}
          {phase === "error" && (
            <Pressable onPress={() => Linking.openURL(latest.url)}>
              <Text style={[s.sub, { textDecorationLine: "underline" }]}>브라우저로 내려받기</Text>
            </Pressable>
          )}
          {phase === "ask" && (
            <Text style={s.hint}>처음 한 번은 &apos;출처를 알 수 없는 앱 설치&apos;를 허용해야 할 수 있어요. 허용 화면이 나오면 켜고 돌아와 주세요.</Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 24 },
  box: { width: "100%", maxWidth: 420, backgroundColor: "#fff", borderRadius: 20, padding: 22, gap: 12 },
  title: { fontSize: 19, fontWeight: "800", color: "#1d1d22" },
  sub: { fontSize: 14, color: "#6f6f76", lineHeight: 20 },
  hint: { fontSize: 12, color: "#8a8a92", lineHeight: 17 },
  row: { flexDirection: "row", gap: 10, marginTop: 4 },
  btn: { flex: 1, height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: BRAND },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  ghost: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#e9e9ec" },
  ghostText: { color: "#1d1d22", fontWeight: "700", fontSize: 16 },
  bar: { height: 10, borderRadius: 5, backgroundColor: "#f1f1f3", overflow: "hidden" },
  fill: { height: 10, backgroundColor: BRAND },
});
