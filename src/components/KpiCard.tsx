import React from 'react';

interface KpiCardProps {
  label: string;
  value: string;
  subtext?: string;
  emphasis?: 'default' | 'olive' | 'terracotta' | 'warning';
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  emphasis = 'default',
}) => {
  const valueColor =
    emphasis === 'olive'
      ? 'text-[#2C4A3E]'
      : emphasis === 'terracotta'
        ? 'text-[#B54D32]'
        : emphasis === 'warning'
          ? 'text-[#B45309]'
          : 'text-[#1A211D]';

  return (
    <div className="bg-white border border-[#E2DFD5] rounded-lg p-4 flex flex-col justify-between gap-2 transition-colors duration-150 hover:border-[#C9C3B4]">
      <div className="text-xs font-medium text-[#545D57] leading-tight">
        {label}
      </div>
      <div
        className={`text-xl xl:text-2xl font-semibold tracking-tight font-mono-tabular ${valueColor} leading-none`}
      >
        {value}
      </div>
      {subtext ? (
        <div className="text-[11px] text-[#6B736E] leading-snug truncate" title={subtext}>
          {subtext}
        </div>
      ) : null}
    </div>
  );
};
