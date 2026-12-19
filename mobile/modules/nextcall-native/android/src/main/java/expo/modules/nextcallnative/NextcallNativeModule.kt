package expo.modules.nextcallnative

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.input.InputManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.telephony.SmsManager
import android.view.InputDevice
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * 곧차례 매장 앱 네이티브 기능
 * 1) Zebra 핸드 스캐너(DataWedge): 스캔 결과를 인텐트로 받아 JS 의 onScan 이벤트로 전달
 *    - 앱 시작 시 DataWedge 에 'Nextcall' 프로필을 만들어 이 앱에 연결하고, 결과를 인텐트(브로드캐스트)로 보내게 설정
 * 2) 문자 보내기: 매장 휴대폰 요금제로 손님에게 문자(SEND_SMS 권한 필요, 권한 요청은 JS 쪽)
 * 3) 스캐너 연결 확인: 블루투스·USB 로 붙은 키보드형 스캐너(HANIS SM530, Zebra DS8178 HID 모드 등) 목록과 연결·끊김 알림
 */
class NextcallNativeModule : Module() {
  private val scanAction = "kr.nextcall.store.SCAN"
  private var receiver: BroadcastReceiver? = null
  private var inputListener: InputManager.InputDeviceListener? = null

  /** 외부(블루투스·USB) 키보드형 입력 장치 = 스캐너 후보 */
  private fun scanners(): List<Map<String, Any>> {
    val builtIn = Regex("gpio|qpnp|pon|volume|touch|fingerprint|power|sec_|uinput|virtual", RegexOption.IGNORE_CASE)
    return InputDevice.getDeviceIds().toList().mapNotNull { InputDevice.getDevice(it) }.filter { d ->
      !d.isVirtual &&
        (d.sources and InputDevice.SOURCE_KEYBOARD) == InputDevice.SOURCE_KEYBOARD &&
        (if (Build.VERSION.SDK_INT >= 29) d.isExternal else !builtIn.containsMatchIn(d.name))
    }.map { d -> mapOf("id" to d.id, "name" to d.name, "vendorId" to d.vendorId, "productId" to d.productId) }
  }

  private fun hasDataWedge(): Boolean = runCatching {
    context.packageManager.getPackageInfo("com.symbol.datawedge", 0); true
  }.getOrDefault(false)
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("context 없음")

  override fun definition() = ModuleDefinition {
    Name("NextcallNative")
    Events("onScan", "onDevices")

    OnCreate {
      val r = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, intent: Intent?) {
          val data = intent?.getStringExtra("com.symbol.datawedge.data_string") ?: return
          val type = intent.getStringExtra("com.symbol.datawedge.label_type") ?: ""
          sendEvent("onScan", mapOf("data" to data.trim(), "source" to "ZEBRA", "type" to type))
        }
      }
      receiver = r
      val filter = IntentFilter(scanAction).apply { addCategory(Intent.CATEGORY_DEFAULT) }
      if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(r, filter, Context.RECEIVER_EXPORTED)
      else @Suppress("UnspecifiedRegisterReceiverFlag") context.registerReceiver(r, filter)

      // 스캐너 연결·끊김을 바로 알림
      val im = context.getSystemService(Context.INPUT_SERVICE) as InputManager
      val l = object : InputManager.InputDeviceListener {
        private fun push() = sendEvent("onDevices", mapOf("scanners" to scanners(), "dataWedge" to hasDataWedge()))
        override fun onInputDeviceAdded(id: Int) = push()
        override fun onInputDeviceRemoved(id: Int) = push()
        override fun onInputDeviceChanged(id: Int) = push()
      }
      inputListener = l
      im.registerInputDeviceListener(l, Handler(Looper.getMainLooper()))
    }

    OnDestroy {
      receiver?.let { runCatching { context.unregisterReceiver(it) } }
      receiver = null
      inputListener?.let { l -> runCatching { (context.getSystemService(Context.INPUT_SERVICE) as InputManager).unregisterInputDeviceListener(l) } }
      inputListener = null
    }

    /** 지금 연결된 스캐너 목록 + Zebra 기기(DataWedge 내장) 여부 */
    Function("getDevices") { mapOf("scanners" to scanners(), "dataWedge" to hasDataWedge()) }

    /** DataWedge 프로필 자동 설정(Zebra 기기가 아니면 아무 일도 일어나지 않음) */
    Function("setupDataWedge") {
      val pkg = context.packageName
      val profile = Bundle().apply {
        putString("PROFILE_NAME", "Nextcall")
        putString("PROFILE_ENABLED", "true")
        putString("CONFIG_MODE", "CREATE_IF_NOT_EXIST")
        putParcelableArray("APP_LIST", arrayOf(Bundle().apply {
          putString("PACKAGE_NAME", pkg)
          putStringArray("ACTIVITY_LIST", arrayOf("*"))
        }))
      }
      val intentPlugin = Bundle().apply {
        putString("PLUGIN_NAME", "INTENT")
        putString("RESET_CONFIG", "true")
        putBundle("PARAM_LIST", Bundle().apply {
          putString("intent_output_enabled", "true")
          putString("intent_action", scanAction)
          putString("intent_category", Intent.CATEGORY_DEFAULT)
          putString("intent_delivery", "2") // 2 = 브로드캐스트
        })
      }
      val keystrokePlugin = Bundle().apply {
        putString("PLUGIN_NAME", "KEYSTROKE")
        putString("RESET_CONFIG", "true")
        putBundle("PARAM_LIST", Bundle().apply { putString("keystroke_output_enabled", "false") })
      }
      profile.putParcelableArrayList("PLUGIN_CONFIG", arrayListOf(intentPlugin, keystrokePlugin))
      context.sendBroadcast(Intent().apply {
        action = "com.symbol.datawedge.api.ACTION"
        putExtra("com.symbol.datawedge.api.SET_CONFIG", profile)
      })
      true
    }

    /** 문자 보내기: 긴 문자는 나눠서 보냄. 권한은 JS 에서 미리 받아야 함 */
    AsyncFunction("sendSms") { phone: String, text: String ->
      val digits = phone.filter { it.isDigit() }
      if (digits.length < 10) throw IllegalArgumentException("전화번호가 올바르지 않아요")
      val sms: SmsManager =
        if (Build.VERSION.SDK_INT >= 31) context.getSystemService(SmsManager::class.java)
        else @Suppress("DEPRECATION") SmsManager.getDefault()
      val parts = sms.divideMessage(text)
      if (parts.size > 1) sms.sendMultipartTextMessage(digits, null, parts, null, null)
      else sms.sendTextMessage(digits, null, text, null, null)
      true
    }

    Function("isAvailable") { true }
  }
}
