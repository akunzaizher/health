import React from 'react';
import { Sparkles } from 'lucide-react';
import { GestureDialog } from './GestureSheet';

interface AiConfigPromptModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onGoConfigure: () => void;
}

/**
 * 未配置大模型 API 时的统一液态玻璃确认弹窗
 * 仅允许通过取消 / 添加配置 / 系统返回与 Esc 关闭（蒙层点击无响应）
 */
export const AiConfigPromptModal: React.FC<AiConfigPromptModalProps> = ({
  isOpen,
  onCancel,
  onGoConfigure,
}) => {
  return (
    <GestureDialog
      isOpen={isOpen}
      onCancel={onCancel}
      zIndexClass="z-[70]"
      dialogClassName="w-full max-w-[330px] rounded-3xl t-modal-glass p-5 space-y-4 shadow-2xl"
      backLayerKey="ai-config-prompt"
    >
      <div className="flex items-center gap-2">
        <span
          className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            background: 'color-mix(in srgb, var(--t-accent) 16%, transparent)',
            color: 'var(--t-accent)',
          }}
        >
          <Sparkles className="w-4 h-4" />
        </span>
        <h3 className="text-[15px] font-bold">前往添加大模型配置</h3>
      </div>

      <p
        className="text-xs leading-relaxed"
        style={{ color: 'var(--t-text-secondary)' }}
      >
        尚未配置大模型 API。
      </p>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="py-2.5 rounded-2xl t-card-muted text-xs font-semibold active:scale-95 transition"
        >
          取消
        </button>
        <button
          type="button"
          onClick={onGoConfigure}
          className="py-2.5 rounded-2xl t-btn-accent text-xs font-semibold active:scale-95 transition"
        >
          添加配置
        </button>
      </div>
    </GestureDialog>
  );
};
