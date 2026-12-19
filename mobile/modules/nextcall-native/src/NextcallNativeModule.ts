import { NativeModule, requireNativeModule } from "expo";

export type ScanEvent = { data: string; source: string; type: string };
export type InputScanner = { id: number; name: string; vendorId: number; productId: number };
export type DevicesEvent = { scanners: InputScanner[]; dataWedge: boolean; unsupported?: boolean };

declare class NextcallNativeModule extends NativeModule<{ onScan: (e: ScanEvent) => void; onDevices: (e: DevicesEvent) => void }> {
  setupDataWedge(): boolean;
  sendSms(phone: string, text: string): Promise<boolean>;
  isAvailable(): boolean;
  getDevices(): DevicesEvent;
}

export default requireNativeModule<NextcallNativeModule>("NextcallNative");
