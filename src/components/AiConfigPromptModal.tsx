import React from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';

interface AiConfigPromptModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onGoConfigure: () => void;
}

/**
 * 未配置大模型 API 时的统一液态玻璃确认弹窗
 * 仅允许点击 × / 取消 / 添加配置关闭
 */
export const AiConfigPromptModal: React.FC<AiConfigPromptModalProps> = ({
  isOpen,
  onCancel,
  onGoConfigure,
}) => {
  if (!isOpen) return null;

  const portalRoot = document.getElementById('app-modal-root') ?? document.body;

  return createPortal(
    <div className="fixed inset-0 z-[70] t-modal-backdrop flex items-center justify-center p-5">
      <div className="w-full max-w-[330px] rounded-3xl t-modal-glass p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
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
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭"
            className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p
          className="text-xs leading-relaxed"
          style={{ color: 'var(--t-text-secondary)' }}
        >
          您尚未添加大模型 API 配置，暂无法使用 AI 检索食品营养成分与自动分类功能。是否前往设置页面添加配置？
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
      </div>
    </div>,
    portalRoot
  );
};
