import React from 'react';

interface CompareViewProps {
  originalSrc: string;
  resultSrc: string;
}

const CompareView: React.FC<CompareViewProps> = ({ originalSrc, resultSrc }) => {
  return (
    <div className="w-full h-full flex flex-col md:flex-row gap-6 items-center justify-center p-4">
      {/* Original Image */}
      <div className="flex-1 w-full flex flex-col items-center gap-3 min-w-0">
        <div className="bg-slate-800/80 text-slate-300 text-sm font-medium px-3 py-1 rounded-full backdrop-blur-sm border border-slate-700">
          原图
        </div>
        <div className="relative w-full flex items-center justify-center bg-slate-900/50 rounded-xl border border-slate-800 p-2 h-full overflow-hidden">
             <img
              src={originalSrc}
              alt="Original"
              className="max-w-full max-h-[65vh] object-contain rounded-lg shadow-lg"
            />
        </div>
      </div>

      {/* Result Image */}
      <div className="flex-1 w-full flex flex-col items-center gap-3 min-w-0">
        <div className="bg-gradient-to-r from-pink-500/20 to-violet-500/20 text-pink-200 border border-pink-500/30 text-sm font-medium px-3 py-1 rounded-full backdrop-blur-sm">
          消除后
        </div>
        <div className="relative w-full flex items-center justify-center bg-slate-900/50 rounded-xl border border-pink-900/30 p-2 h-full overflow-hidden">
            <img
              src={resultSrc}
              alt="Result"
              className="max-w-full max-h-[65vh] object-contain rounded-lg shadow-lg shadow-pink-900/10"
            />
        </div>
      </div>
    </div>
  );
};

export default CompareView;