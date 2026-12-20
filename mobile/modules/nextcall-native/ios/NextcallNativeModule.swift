import ExpoModulesCore

// 아이폰에는 Zebra DataWedge 가 없음.
// 블루투스 스캐너는 키보드(HID) 입력으로 웹 화면이 직접 받는다.
public class NextcallNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NextcallNative")
    Events("onScan", "onDevices")
    // 아이폰은 연결된 블루투스 키보드 목록을 앱에 알려 주지 않음 → 스캔이 들어오면 웹이 표시
    Function("getDevices") { () -> [String: Any] in ["scanners": [], "dataWedge": false, "unsupported": true] }
    Function("setupDataWedge") { () -> Bool in false }
    Function("isAvailable") { () -> Bool in false }
  }
}
