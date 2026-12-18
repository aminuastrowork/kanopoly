import React from 'react';

const DICE_ROTS: Record<number, [number, number]> = {
  1: [0, 0],
  2: [0, -90],
  3: [0, -180],
  4: [0, 90],
  5: [-90, 0],
  6: [90, 0],
};

interface DiceCube3DProps {
  value: number;
  spinSeed: number;
  isSpinning: boolean;
}

export const DiceCube3D: React.FC<DiceCube3DProps> = ({ value, spinSeed, isSpinning }) => {
  const [rx, ry] = DICE_ROTS[value] || [0, 0];
  const extraX = isSpinning ? 360 * (1 + (spinSeed % 2)) : 0;
  const extraY = isSpinning ? 360 * (1 + ((spinSeed + 1) % 2)) : 0;

  return (
    <div
      className="cube"
      style={{ transform: `rotateX(${rx + extraX}deg) rotateY(${ry + extraY}deg)` }}
      aria-label={`Die showing ${value}`}
    >
      <div className="face face-1">
        <span className="pip red col-start-2 row-start-2" />
      </div>
      <div className="face face-2">
        <span className="pip col-start-1 row-start-1" />
        <span className="pip col-start-3 row-start-3" />
      </div>
      <div className="face face-3">
        <span className="pip col-start-1 row-start-1" />
        <span className="pip col-start-2 row-start-2" />
        <span className="pip col-start-3 row-start-3" />
      </div>
      <div className="face face-4">
        <span className="pip col-start-1 row-start-1" />
        <span className="pip col-start-3 row-start-1" />
        <span className="pip col-start-1 row-start-3" />
        <span className="pip col-start-3 row-start-3" />
      </div>
      <div className="face face-5">
        <span className="pip col-start-1 row-start-1" />
        <span className="pip col-start-3 row-start-1" />
        <span className="pip col-start-2 row-start-2" />
        <span className="pip col-start-1 row-start-3" />
        <span className="pip col-start-3 row-start-3" />
      </div>
      <div className="face face-6">
        <span className="pip col-start-1 row-start-1" />
        <span className="pip col-start-3 row-start-1" />
        <span className="pip col-start-1 row-start-2" />
        <span className="pip col-start-3 row-start-2" />
        <span className="pip col-start-1 row-start-3" />
        <span className="pip col-start-3 row-start-3" />
      </div>
    </div>
  );
};
