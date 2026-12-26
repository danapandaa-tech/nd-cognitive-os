import { useStore } from '../../logic/useStore';
import { getCreatorHint } from '../../logic/creatorHint';

/** Offers Creator OS when that would help. Nothing is sent until the person clicks. */
export default function CreatorHint() {
  const state = useStore((s) => s.cognitiveState);
  const suggestion = getCreatorHint(state);
  if (!suggestion) return null;

  return (
    <section className="card border-indigo-500/30">
      <h3 className="text-base font-medium text-gray-100">{suggestion.offer}</h3>
      <p className="text-sm text-gray-300 mt-1 mb-4">{suggestion.detail}</p>
      <a
        href={suggestion.url}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-primary inline-flex items-center min-h-[44px] text-sm"
      >
        Open Creator OS
      </a>
      <p className="text-xs text-gray-400 mt-3">
        Opens in a new tab with the suggestion “{suggestion.name}”. Your state, energy and history are not shared.
      </p>
    </section>
  );
}
