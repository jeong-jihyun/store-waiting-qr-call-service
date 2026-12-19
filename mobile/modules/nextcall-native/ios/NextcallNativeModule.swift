import ExpoModulesCore

// 아이폰은 앱이 문자를 직접 보낼 수 없고(애플 정책), Zebra DataWedge 도 없음.
// 블루투스 스캐너는 키보드(HID) 입력으로 웹 화면이 직접 받는다.
public class NextcallNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NextcallNative")
    Events("onScan")
    Function("setupDataWedge") { () -> Bool in false }
    AsyncFunction("sendSms") { (phone: String, text: String) -> Bool in
      return false
    }
    Function("isAvailable") { () -> Bool in false }
  }
}
