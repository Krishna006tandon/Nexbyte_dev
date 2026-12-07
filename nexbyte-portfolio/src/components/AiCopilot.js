import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaRobot, FaTimes, FaPaperPlane, FaArrowRight } from 'react-icons/fa';
import './AiCopilot.css';

const QUICK_PROMPTS = [
  'How much does an MVP Web App cost?',
  'How does the internship program work?',
  'Can I book a 15-min consultation call?',
];

const ACTION_ROUTES = {
  estimator: '/#quote-calculator',
  contact: '/contact',
  internship: '/signup',
  projects: '/projects',
};

const AiCopilot = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hi! I am NexByte AI. Ask me about project quotes, tech stacks, timelines, or our internship program.',
      suggestedAction: 'estimator',
      suggestedLabel: 'Open Quote Estimator',
    },
  ]);

  const sendMessage = async (textToSend) => {
    const trimmed = String(textToSend || input).trim();
    if (!trimmed || loading) return;

    const nextHistory = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/ai/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory.slice(-4).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply || 'Please check our Quote Estimator or Contact page for more details.',
          suggestedAction: data.suggestedAction || 'estimator',
          suggestedLabel: data.suggestedLabel || 'Explore',
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Network hiccup — you can explore our Quote Estimator or book a 15-min call directly.',
          suggestedAction: 'contact',
          suggestedLabel: 'Book 15-Min Call',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleActionClick = (action) => {
    const target = ACTION_ROUTES[action] || '/';
    if (target === '/#quote-calculator') {
      navigate('/');
      setTimeout(() => {
        const el = document.getElementById('quote-calculator');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } else {
      navigate(target);
    }
    setOpen(false);
  };

  return (
    <div className="ai-copilot-root">
      {open && (
        <div className="ai-copilot-window">
          <div className="ai-copilot-header">
            <div className="ai-copilot-title">
              <FaRobot />
              <span>Ask NexByte AI</span>
            </div>
            <button type="button" className="ai-copilot-close" onClick={() => setOpen(false)} aria-label="Close AI Copilot">
              <FaTimes />
            </button>
          </div>

          <div className="ai-copilot-messages">
            {messages.map((msg, idx) => (
              <div key={idx} className={`ai-msg ${msg.role}`}>
                <p>{msg.text}</p>
                {msg.role === 'assistant' && msg.suggestedAction && (
                  <button
                    type="button"
                    className="ai-msg-action"
                    onClick={() => handleActionClick(msg.suggestedAction)}
                  >
                    {msg.suggestedLabel} <FaArrowRight />
                  </button>
                )}
              </div>
            ))}
            {loading && <div className="ai-msg assistant">Thinking...</div>}
          </div>

          <div className="ai-copilot-quick">
            {QUICK_PROMPTS.map((q, i) => (
              <button key={i} type="button" onClick={() => sendMessage(q)} disabled={loading}>
                {q}
              </button>
            ))}
          </div>

          <form
            className="ai-copilot-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              type="text"
              placeholder="Ask about cost, tech stack, internship..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Send message">
              <FaPaperPlane />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        className="ai-copilot-fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Toggle NexByte AI Assistant"
      >
        <FaRobot />
        <span>Ask NexByte AI</span>
      </button>
    </div>
  );
};

export default AiCopilot;
