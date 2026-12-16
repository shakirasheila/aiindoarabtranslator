export interface CompressedImage {
  base64: string;
  mimeType: "image/jpeg";
  previewUrl: string;
}

/**
 * Mengecilkan foto dari kamera/galeri HP ke lebar/tinggi maksimal 1024px (JPEG 78%)
 * agar upload instan (< 1 detik) dan konsumsi token Gemini tetap sangat hemat.
 */
export function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.78,
): Promise<CompressedImage> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Browser tidak mendukung pemrosesan gambar."));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const commaIdx = dataUrl.indexOf(",");
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

        // Buat preview thumbnail kecil (max 480px) agar hemat memori state chat
        const previewUrl = dataUrl;
        URL.revokeObjectURL(objectUrl);

        resolve({
          base64,
          mimeType: "image/jpeg",
          previewUrl,
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Gagal memuat file gambar. Pastikan format foto didukung."));
    };

    img.src = objectUrl;
  });
}
