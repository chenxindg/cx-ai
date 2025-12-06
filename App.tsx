import React, { useState, useRef, useEffect } from 'react';
import { 
  Upload, 
  Eraser, 
  Brush, 
  Undo, 
  Trash2, 
  Download, 
  Sparkles, 
  Image as ImageIcon,
  Loader2,
  History as HistoryIcon,
  X,
  Clock,
  ZoomIn,
  ZoomOut,
  Maximize,
  Hand
} from 'lucide-react';
import { ToolType } from './types';
import { loadImageFromFile, compositeImage } from './utils/canvasUtils';
import { removeBlemish } from './services/geminiService';
import CompareView from './components/CompareView';

interface GenerationHistoryItem {
  id: string;
  original: string;
  result: string;
  timestamp: number;
}

const App: React.FC = () => {
  // State
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [originalImageObj, setOriginalImageObj] = useState<HTMLImageElement | null>(null);
  const [resultImage, setResultImage] = useState<string | null>(null);
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const [tool, setTool] = useState<ToolType>(ToolType.BRUSH);
  const [brushSize, setBrushSize] = useState(40);
  const [undoHistory, setUndoHistory] = useState<ImageData[]>([]); // Undo stack for mask
  
  const [generationHistory, setGenerationHistory] = useState<GenerationHistoryItem[]>([]);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);

  // Zoom & Pan State
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  
  const [cursorPos, setCursorPos] = useState<{x: number, y: number} | null>(null);
  const [isHoveringCanvas, setIsHoveringCanvas] = useState(false);
  
  // Panning State
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number, y: number, initialPan: {x: number, y: number} } | null>(null);

  // Refs
  const containerRef = useRef<HTMLDivElement>(null); // Viewport container
  const imageCanvasRef = useRef<HTMLCanvasElement>(null); // Draws the image
  const maskCanvasRef = useRef<HTMLCanvasElement>(null); // Draws the red mask
  const isDrawing = useRef(false);

  // Keyboard Event Listeners (Spacebar for Pan)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
             e.preventDefault();
        }
        setIsSpacePressed(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
        setIsDragging(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Initialize Canvas when image loads or when returning from result view
  useEffect(() => {
    // Only run this if we are in "Edit Mode" (resultImage is null) and have an imageUrl
    if (imageUrl && !resultImage && imageCanvasRef.current && maskCanvasRef.current && containerRef.current) {
      const img = new Image();
      img.src = imageUrl;
      img.onload = () => {
        setOriginalImageObj(img);
        
        // Use natural dimensions
        const width = img.naturalWidth;
        const height = img.naturalHeight;

        // Set dimensions for both canvases
        imageCanvasRef.current!.width = width;
        imageCanvasRef.current!.height = height;
        maskCanvasRef.current!.width = width;
        maskCanvasRef.current!.height = height;

        // Draw image
        const ctx = imageCanvasRef.current!.getContext('2d');
        if (ctx) {
            ctx.drawImage(img, 0, 0);
        }
        
        // Clear mask
        const maskCtx = maskCanvasRef.current!.getContext('2d');
        if (maskCtx) {
            maskCtx.clearRect(0, 0, width, height);
            saveUndoHistory();
        }

        // Calculate initial Fit Zoom
        fitZoom(img);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl, resultImage]); 

  const fitZoom = (img: HTMLImageElement) => {
    if (containerRef.current) {
      const containerW = containerRef.current.clientWidth - 48; // padding
      const containerH = containerRef.current.clientHeight - 48;
      
      const scaleW = containerW / img.naturalWidth;
      const scaleH = containerH / img.naturalHeight;
      
      // Default to fitting the image
      setZoom(Math.min(scaleW, scaleH, 1)); 
      setPan({ x: 0, y: 0 }); // Center image
    }
  };

  const handleZoomIn = () => setZoom(prev => Math.min(prev * 1.2, 5));
  const handleZoomOut = () => setZoom(prev => Math.max(prev / 1.2, 0.05));
  const handleFit = () => {
    if (originalImageObj) fitZoom(originalImageObj);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setResultImage(null);
      setError(null);
      setUndoHistory([]);
      try {
        const img = await loadImageFromFile(selectedFile);
        setImageUrl(img.src);
      } catch (err) {
        setError("加载图片失败");
      }
    }
  };

  const handleContinueEditing = () => {
    if (resultImage) {
      setImageUrl(resultImage);
      setResultImage(null);
      setUndoHistory([]);
      setFile(null);
    }
  };

  const saveUndoHistory = () => {
    if (maskCanvasRef.current) {
      const ctx = maskCanvasRef.current.getContext('2d');
      if (ctx) {
        setUndoHistory(prev => {
            const newHistory = [...prev, ctx.getImageData(0, 0, maskCanvasRef.current!.width, maskCanvasRef.current!.height)];
            return newHistory.slice(-20);
        });
      }
    }
  };

  const handleUndo = () => {
    if (undoHistory.length > 1 && maskCanvasRef.current) {
      const newHistory = [...undoHistory];
      newHistory.pop();
      const previousState = newHistory[newHistory.length - 1];
      
      const ctx = maskCanvasRef.current.getContext('2d');
      if (ctx && previousState) {
        ctx.putImageData(previousState, 0, 0);
        setUndoHistory(newHistory);
      }
    } else if (undoHistory.length === 1 && maskCanvasRef.current) {
       const ctx = maskCanvasRef.current.getContext('2d');
       if(ctx) {
           ctx.clearRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
           setUndoHistory([]);
       }
    }
  };

  const clearMask = () => {
      if (maskCanvasRef.current) {
          const ctx = maskCanvasRef.current.getContext('2d');
          if (ctx) {
              ctx.clearRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
              saveUndoHistory();
          }
      }
  };

  // Check if we are in panning mode (Move Tool or Spacebar held)
  const isPanningMode = tool === ToolType.MOVE || isSpacePressed;

  // Mouse / Touch Handlers
  const getClientPos = (e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    if ('touches' in e) {
      return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
    return { x: (e as MouseEvent | React.MouseEvent).clientX, y: (e as MouseEvent | React.MouseEvent).clientY };
  };

  const getCanvasPos = (e: MouseEvent | TouchEvent) => {
    if (!maskCanvasRef.current) return { x: 0, y: 0 };
    const rect = maskCanvasRef.current.getBoundingClientRect();
    const { x, y } = getClientPos(e as any); // Cast for sharing helper

    // Map screen coordinates to full resolution canvas coordinates
    // We can rely on getBoundingClientRect which accounts for CSS transform (scale/translate)
    return {
      x: (x - rect.left) * (maskCanvasRef.current.width / rect.width),
      y: (y - rect.top) * (maskCanvasRef.current.height / rect.height)
    };
  };

  const handleMouseDown = (e: React.MouseEvent | React.TouchEvent) => {
    const { x, y } = getClientPos(e);
    
    if (isPanningMode) {
      setIsDragging(true);
      dragStartRef.current = {
        x,
        y,
        initialPan: { ...pan }
      };
    } else {
      // If clicking background while in Brush mode, do nothing? 
      // Or check if target is canvas.
      // But we attached this to wrapper or canvas?
      // For best UX, let's attach to the wrapper/canvas.
      // If `e.target` is the canvas, start drawing.
      if (e.target === maskCanvasRef.current) {
        startDrawing(e);
      }
    }
  };

  const handleContainerMouseDown = (e: React.MouseEvent | React.TouchEvent) => {
      // If user clicks the gray background area to pan
      if (isPanningMode) {
          const { x, y } = getClientPos(e);
          setIsDragging(true);
          dragStartRef.current = {
            x,
            y,
            initialPan: { ...pan }
          };
      }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (tool === ToolType.MOVE) {
      setZoom(prev => {
        const zoomFactor = 1.1;
        const newZoom = e.deltaY < 0 ? prev * zoomFactor : prev / zoomFactor;
        return Math.min(Math.max(newZoom, 0.05), 5);
      });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    setCursorPos({ x: e.clientX, y: e.clientY });

    if (isPanningMode && isDragging && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setPan({
        x: dragStartRef.current.initialPan.x + dx,
        y: dragStartRef.current.initialPan.y + dy
      });
    } else if (isDrawing.current) {
      draw(e);
    }
  };
  
  const handleTouchMove = (e: React.TouchEvent) => {
     if (isPanningMode && isDragging && dragStartRef.current) {
        const dx = e.touches[0].clientX - dragStartRef.current.x;
        const dy = e.touches[0].clientY - dragStartRef.current.y;
        setPan({
          x: dragStartRef.current.initialPan.x + dx,
          y: dragStartRef.current.initialPan.y + dy
        });
     } else if (isDrawing.current) {
        draw(e);
     }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    stopDrawing();
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    if (!maskCanvasRef.current) return;
    isDrawing.current = true;
    const ctx = maskCanvasRef.current.getContext('2d');
    if (!ctx) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Brush size is in Image Pixels (constant relative to image)
    ctx.lineWidth = brushSize; 
    
    if (tool === ToolType.BRUSH) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(255, 50, 50, 0.6)';
    } else if (tool === ToolType.ERASER) {
      ctx.globalCompositeOperation = 'destination-out';
    }

    const { x, y } = getCanvasPos(e.nativeEvent as any);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing.current || !maskCanvasRef.current) return;
    const ctx = maskCanvasRef.current.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCanvasPos(e.nativeEvent as any);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (isDrawing.current) {
      isDrawing.current = false;
      if (maskCanvasRef.current) {
          const ctx = maskCanvasRef.current.getContext('2d');
          ctx?.closePath();
          saveUndoHistory();
      }
    }
  };

  const handleProcess = async () => {
    if (!originalImageObj || !imageCanvasRef.current || !maskCanvasRef.current || !imageUrl) return;
    
    setIsProcessing(true);
    setError(null);

    try {
      const compositeBase64 = compositeImage(
        originalImageObj,
        maskCanvasRef.current,
        imageCanvasRef.current.width,
        imageCanvasRef.current.height
      );

      const processedImage = await removeBlemish(compositeBase64);
      setResultImage(processedImage);

      setGenerationHistory(prev => [{
        id: Date.now().toString(),
        original: imageUrl,
        result: processedImage,
        timestamp: Date.now()
      }, ...prev]);
      
    } catch (err: any) {
      setError(err.message || "处理过程中出错。");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (resultImage) {
      const link = document.createElement('a');
      link.download = `magic-eraser-${Date.now()}.png`;
      link.href = resultImage;
      link.click();
    }
  };

  const resetAll = () => {
    setFile(null);
    setImageUrl(null);
    setResultImage(null);
    setOriginalImageObj(null);
    setUndoHistory([]);
    setError(null);
    setZoom(1);
    setPan({x: 0, y: 0});
    setIsSpacePressed(false);
  };

  const restoreFromHistory = (item: GenerationHistoryItem) => {
    setImageUrl(item.original);
    setResultImage(item.result);
    setUndoHistory([]);
    setShowHistoryPanel(false);
  };

  const deleteHistoryItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setGenerationHistory(prev => prev.filter(item => item.id !== id));
  };

  return (
    <div className="min-h-screen flex flex-col items-center bg-slate-950 text-slate-100 font-sans">
      
      {/* Custom Cursor - Scaled by Zoom */}
      {isHoveringCanvas && cursorPos && imageUrl && !resultImage && !isPanningMode && (
        <div 
          className="fixed pointer-events-none z-[60] rounded-full border-2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75 ease-out flex items-center justify-center"
          style={{ 
            left: cursorPos.x, 
            top: cursorPos.y, 
            width: brushSize * zoom, 
            height: brushSize * zoom,
            borderColor: tool === ToolType.BRUSH ? 'rgba(255, 100, 100, 0.8)' : 'rgba(100, 150, 255, 0.8)',
            backgroundColor: tool === ToolType.BRUSH ? 'rgba(255, 50, 50, 0.1)' : 'rgba(50, 100, 255, 0.1)',
            boxShadow: '0 0 10px rgba(0,0,0,0.3)'
          }}
        >
            <div className="w-1 h-1 bg-white/50 rounded-full"></div>
        </div>
      )}

      {/* Header */}
      <header className="w-full p-4 border-b border-slate-800 bg-slate-900/50 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Sparkles className="text-pink-500" />
            <h1 className="text-xl font-bold bg-gradient-to-r from-pink-500 to-violet-500 bg-clip-text text-transparent">
              MagicEraser AI
            </h1>
          </div>
          
          <div className="flex gap-4">
             {imageUrl && (
               <>
                 <button 
                  onClick={resetAll}
                  className="text-slate-400 hover:text-white px-3 py-2 text-sm transition-colors"
                 >
                   重新上传
                 </button>
                 <button
                  onClick={() => setShowHistoryPanel(true)}
                  className="text-slate-400 hover:text-white px-3 py-2 text-sm transition-colors flex items-center gap-1"
                  title="历史记录"
                 >
                   <HistoryIcon size={18} />
                   <span className="hidden sm:inline">历史记录</span>
                 </button>
               </>
             )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl p-4 flex flex-col md:flex-row gap-6 relative h-[calc(100vh-80px)]">
        
        {/* Left Toolbar */}
        {imageUrl && !resultImage && (
          <aside className="w-full md:w-64 flex flex-col gap-6 bg-slate-900/50 p-6 rounded-2xl border border-slate-800 h-fit shrink-0">
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">工具</h3>
              <div className="flex gap-2">
                <button
                  onClick={() => setTool(ToolType.BRUSH)}
                  className={`flex-1 flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${
                    tool === ToolType.BRUSH && !isPanningMode
                    ? 'bg-pink-500/10 border-pink-500 text-pink-500' 
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-750'
                  }`}
                  title="画笔"
                >
                  <Brush size={20} className="mb-1" />
                  <span className="text-xs">画笔</span>
                </button>
                <button
                  onClick={() => setTool(ToolType.ERASER)}
                  className={`flex-1 flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${
                    tool === ToolType.ERASER && !isPanningMode
                    ? 'bg-blue-500/10 border-blue-500 text-blue-500' 
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-750'
                  }`}
                  title="橡皮擦"
                >
                  <Eraser size={20} className="mb-1" />
                  <span className="text-xs">橡皮擦</span>
                </button>
                <button
                  onClick={() => setTool(ToolType.MOVE)}
                  className={`flex-1 flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${
                    tool === ToolType.MOVE || isSpacePressed
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-500' 
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-750'
                  }`}
                  title="移动 (或按住空格)"
                >
                  <Hand size={20} className="mb-1" />
                  <span className="text-xs">移动</span>
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex justify-between items-center">
                 <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">笔触大小</h3>
                 <span className="text-xs text-slate-400">{brushSize}px</span>
              </div>
              
              <div className="relative pt-1">
                <input
                  type="range"
                  min="5"
                  max="150"
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-pink-500 hover:accent-pink-400"
                />
                <div className="flex justify-between text-[10px] text-slate-600 mt-1">
                    <span>小</span>
                    <span>大</span>
                </div>
              </div>
            </div>

            <div className="space-y-4">
               <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">操作</h3>
               <div className="flex gap-2">
                  <button onClick={handleUndo} className="p-3 bg-slate-800 rounded-lg hover:bg-slate-700 flex-1 flex justify-center text-slate-300" title="撤销">
                    <Undo size={18} />
                  </button>
                  <button onClick={clearMask} className="p-3 bg-slate-800 rounded-lg hover:bg-red-900/20 hover:text-red-400 flex-1 flex justify-center text-slate-300" title="清空画布">
                    <Trash2 size={18} />
                  </button>
               </div>
            </div>

            <button
              onClick={handleProcess}
              disabled={isProcessing}
              className="w-full bg-gradient-to-r from-pink-600 to-violet-600 hover:from-pink-500 hover:to-violet-500 text-white font-bold py-4 rounded-xl shadow-lg shadow-pink-900/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-4"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="animate-spin" /> 处理中...
                </>
              ) : (
                <>
                  <Sparkles size={20} /> 开始消除
                </>
              )}
            </button>
          </aside>
        )}

        {/* Canvas Area */}
        <section 
          ref={containerRef}
          onMouseDown={handleContainerMouseDown}
          onWheel={handleWheel}
          className="flex-1 flex flex-col relative bg-slate-900/30 rounded-2xl border border-slate-800 overflow-hidden"
          style={{ cursor: isPanningMode ? (isDragging ? 'grabbing' : 'grab') : 'default' }}
        >
          
          {!imageUrl && (
             <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="pointer-events-auto text-center p-10 border-2 border-dashed border-slate-700 rounded-2xl hover:border-slate-500 transition-colors bg-slate-900/50">
                  <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-6 text-slate-500">
                    <ImageIcon size={40} />
                  </div>
                  <h2 className="text-2xl font-bold mb-2">上传图片</h2>
                  <p className="text-slate-400 mb-6 max-w-md">
                    支持格式: PNG, JPG, JPEG, WEBP
                  </p>
                  <label className="cursor-pointer bg-white text-slate-900 font-semibold px-6 py-3 rounded-full hover:bg-slate-200 transition-all">
                    选择文件
                    <input 
                      type="file" 
                      className="hidden" 
                      accept="image/png, image/jpeg, image/jpg, image/webp"
                      onChange={handleFileUpload}
                    />
                  </label>
                </div>
            </div>
          )}

          {imageUrl && !resultImage && (
            <>
                {/* Image Wrapper with Transforms */}
                <div 
                  className="absolute left-1/2 top-1/2 bg-slate-800 shadow-2xl"
                  style={{
                    width: originalImageObj ? originalImageObj.naturalWidth : 0,
                    height: originalImageObj ? originalImageObj.naturalHeight : 0,
                    transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: 'center center',
                    transition: isDragging ? 'none' : 'transform 0.1s ease-out'
                  }}
                  onMouseEnter={() => setIsHoveringCanvas(true)}
                  onMouseLeave={() => {
                      setIsHoveringCanvas(false);
                      if (isDragging) setIsDragging(false);
                      else stopDrawing();
                  }}
                >
                    <canvas 
                        ref={imageCanvasRef} 
                        className="block w-full h-full pointer-events-none" 
                    />
                    <canvas 
                        ref={maskCanvasRef}
                        className="absolute top-0 left-0 w-full h-full touch-none"
                        style={{ cursor: isPanningMode ? 'grab' : 'none' }}
                        onMouseDown={handleMouseDown}
                        onMouseMove={handleMouseMove}
                        onMouseUp={handleMouseUp}
                        onTouchStart={handleMouseDown}
                        onTouchMove={handleTouchMove} 
                        onTouchEnd={handleMouseUp}
                    />
                </div>

                {/* Floating Zoom Controls */}
                <div className="absolute bottom-6 right-6 flex gap-2 z-10 pointer-events-auto">
                    <div className="bg-slate-800/90 backdrop-blur border border-slate-700 rounded-lg p-1 flex items-center shadow-lg">
                        <button 
                            onClick={handleZoomOut}
                            className="p-2 hover:bg-slate-700 rounded text-slate-300 hover:text-white"
                            title="缩小"
                        >
                            <ZoomOut size={20} />
                        </button>
                        <div className="w-px h-6 bg-slate-700 mx-1"></div>
                        <span className="text-xs font-mono w-12 text-center text-slate-400">
                            {Math.round(zoom * 100)}%
                        </span>
                        <div className="w-px h-6 bg-slate-700 mx-1"></div>
                        <button 
                            onClick={handleZoomIn}
                            className="p-2 hover:bg-slate-700 rounded text-slate-300 hover:text-white"
                            title="放大"
                        >
                            <ZoomIn size={20} />
                        </button>
                        <div className="w-px h-6 bg-slate-700 mx-1"></div>
                        <button 
                            onClick={handleFit}
                            className="p-2 hover:bg-slate-700 rounded text-slate-300 hover:text-white"
                            title="适应屏幕"
                        >
                            <Maximize size={18} />
                        </button>
                    </div>
                </div>
            </>
          )}

          {resultImage && imageUrl && (
            <div className="w-full h-full flex flex-col items-center justify-center p-4">
               {/* Comparison View */}
               <div className="w-full h-full relative flex-1">
                 <CompareView originalSrc={imageUrl} resultSrc={resultImage} />
               </div>
               
               {/* Action Buttons */}
               <div className="mt-6 flex flex-wrap gap-4 justify-center shrink-0">
                  <button 
                    onClick={handleContinueEditing}
                    className="flex items-center gap-2 px-6 py-3 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition-all border border-slate-700"
                  >
                    <Undo size={16} /> 继续编辑
                  </button>
                  <button 
                    onClick={handleDownload}
                    className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-pink-600 to-violet-600 hover:from-pink-500 hover:to-violet-500 text-white font-bold shadow-lg shadow-pink-900/20 transition-all"
                  >
                    <Download size={18} /> 保存结果
                  </button>
               </div>
            </div>
          )}

          {/* Error Toast */}
          {error && (
             <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-red-500/90 text-white px-6 py-3 rounded-full shadow-lg backdrop-blur-sm animate-fade-in flex items-center gap-2 z-50">
                <span>⚠️ {error}</span>
                <button onClick={() => setError(null)} className="ml-2 hover:bg-white/20 rounded-full p-1">
                   <span className="sr-only">Dismiss</span>
                   x
                </button>
             </div>
          )}

        </section>

        {/* History Panel */}
        {showHistoryPanel && (
          <div 
            className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex justify-end transition-opacity"
            onClick={() => setShowHistoryPanel(false)}
          >
            <div 
              className="w-full max-w-md bg-slate-900 h-full shadow-2xl border-l border-slate-800 flex flex-col animate-in slide-in-from-right duration-300"
              onClick={e => e.stopPropagation()}
            >
              <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/50">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Clock className="text-pink-500" size={20} />
                  历史记录
                </h2>
                <button 
                  onClick={() => setShowHistoryPanel(false)}
                  className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {generationHistory.length === 0 ? (
                  <div className="text-center text-slate-500 py-10">
                    <HistoryIcon size={40} className="mx-auto mb-4 opacity-50" />
                    <p>暂无历史记录</p>
                  </div>
                ) : (
                  generationHistory.map((item) => (
                    <div 
                      key={item.id}
                      onClick={() => restoreFromHistory(item)}
                      className="group bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 hover:border-pink-500/30 rounded-xl p-3 cursor-pointer transition-all flex gap-3 relative overflow-hidden"
                    >
                      {/* Original Thumbnail */}
                      <div className="w-16 h-16 bg-slate-900 rounded-lg overflow-hidden flex-shrink-0 border border-slate-700">
                        <img src={item.original} className="w-full h-full object-cover opacity-60" alt="orig" />
                      </div>
                      
                      {/* Arrow */}
                      <div className="flex items-center text-slate-500">
                         →
                      </div>

                      {/* Result Thumbnail */}
                      <div className="w-16 h-16 bg-slate-900 rounded-lg overflow-hidden flex-shrink-0 border border-slate-700">
                        <img src={item.result} className="w-full h-full object-cover" alt="result" />
                      </div>

                      <div className="flex-1 flex flex-col justify-center min-w-0">
                         <div className="text-xs text-slate-400 mb-1">
                           {new Date(item.timestamp).toLocaleTimeString()}
                         </div>
                         <div className="text-xs text-slate-500 truncate">
                           ID: {item.id.slice(-6)}
                         </div>
                      </div>

                      {/* Delete Button */}
                      <button 
                        onClick={(e) => deleteHistoryItem(e, item.id)}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-700/50 hover:bg-red-500/80 text-slate-400 hover:text-white opacity-0 group-hover:opacity-100 transition-all"
                        title="删除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;