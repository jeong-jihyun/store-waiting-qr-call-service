import { NativeModule, requireNativeModule } from "expo";

export type ScanEvent = { data: string; source: string; type: string };

declare class NextcallNativeModule extends NativeModule<{ onScan: (e: ScanEvent) => void }> {
  setupDataWedge(): boolean;
  sendSms(phone: string, text: string): Promise<boolean>;
  isAvailable(): boolean;
}

export default requireNativeModule<NextcallNativeModule>("NextcallNative");
