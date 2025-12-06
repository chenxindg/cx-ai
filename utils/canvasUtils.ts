/**
 * Composites the mask layer onto the original image.
 * The mask is drawn in bright red (#FF0000) where the user painted.
 */
export const compositeImage = (
  originalImage: HTMLImageElement,
  maskCanvas: HTMLCanvasElement,
  width: number,
  height: number
): string => {
  const offScreenCanvas = document.createElement('canvas');
  offScreenCanvas.width = width;
  offScreenCanvas.height = height;
  const ctx = offScreenCanvas.getContext('2d');

  if (!ctx) throw new Error("Could not get 2d context");

  // 1. Draw original image
  ctx.drawImage(originalImage, 0, 0, width, height);

  // 2. Draw mask on top
  // We need to color the non-transparent parts of the maskCanvas to RED
  // The maskCanvas currently has white/black/color strokes. We want to ensure it's RED for the AI.
  
  // Create a temporary canvas to process the mask color
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = width;
  tempCanvas.height = height;
  const tempCtx = tempCanvas.getContext('2d');
  if(tempCtx) {
      tempCtx.drawImage(maskCanvas, 0, 0, width, height);
      // Change all non-transparent pixels to solid red
      tempCtx.globalCompositeOperation = 'source-in';
      tempCtx.fillStyle = '#FF0000';
      tempCtx.fillRect(0, 0, width, height);
  }

  // 3. Draw the processed red mask onto the original image
  ctx.drawImage(tempCanvas, 0, 0);

  return offScreenCanvas.toDataURL('image/png');
};

/**
 * Loads an image from a file object
 */
export const loadImageFromFile = (file: File): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
};
