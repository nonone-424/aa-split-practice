import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export const isNativeApp = () => Capacitor.isNativePlatform();

export async function nativePhoto(source: "camera" | "gallery"): Promise<File | null> {
  try {
    const photo = await Camera.getPhoto({
      source: source === "camera" ? CameraSource.Camera : CameraSource.Photos,
      resultType: CameraResultType.DataUrl,
      quality: 88,
      width: 1800,
      height: 1800,
      correctOrientation: true,
      saveToGallery: false,
    });
    if (!photo.dataUrl) return null;
    const blob = await (await fetch(photo.dataUrl)).blob();
    return new File([blob], `receipt.${photo.format || "jpeg"}`, { type: blob.type || "image/jpeg" });
  } catch (error) {
    if (/cancel/i.test(String(error))) return null;
    throw error;
  }
}
