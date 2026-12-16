import { useState, useRef, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Bot, X, Send, Plus, Sparkles } from 'lucide-react';
import { aiChatApi } from './aiChatbotApi';
import './aiChatbot.css';

const renderInline = (text) => {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="chatbot-inline-code">{part.slice(1, -1)}</code>;
    }
    return part;
  });
};

const normalizeMarkdownLines = (text) => {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    // Ensure headings start on a new line and separate from trailing text
    .replace(/\s+(#{1,4}\s+)/g, '\n\n$1')
    // Ensure numbered list items like " 1. " or " 2. " break onto new lines
    .replace(/([^\n])\s+(\d+\.\s+\*\*)/g, '$1\n$2')
    .replace(/([^\n:])\s+(\d+\.\s+[A-Z])/g, '$1\n$2')
    // Ensure bullet items break onto new lines
    .replace(/([^\n])\s+(-\s+\*\*)/g, '$1\n$2')
    .split('\n');
};

const FormattedMessage = ({ content }) => {
  const lines = normalizeMarkdownLines(content);
  const elements = [];
  let listItems = [];
  let listType = null;

  const flushList = (keyPrefix) => {
    if (!listItems.length) return;
    if (listType === 'ol') {
      elements.push(
        <ol key={`${keyPrefix}-ol`} className="chatbot-list chatbot-ol">
          {listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ol>
      );
    } else {
      elements.push(
        <ul key={`${keyPrefix}-ul`} className="chatbot-list chatbot-ul">
          {listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ul>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty-${idx}`);
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushList(`h-${idx}`);
      elements.push(<div key={`h-${idx}`} className="chatbot-md-heading">{renderInline(headingMatch[1])}</div>);
      return;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') flushList(`ol-sw-${idx}`);
      listType = 'ol';
      listItems.push(olMatch[1]);
      return;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') flushList(`ul-sw-${idx}`);
      listType = 'ul';
      listItems.push(ulMatch[1]);
      return;
    }

    flushList(`p-${idx}`);
    elements.push(<p key={`p-${idx}`} className="chatbot-md-p">{renderInline(line)}</p>);
  });

  flushList('end');
  return <>{elements}</>;
};

const ADMIN_PROMPTS = [
  "What are today's bookings?",
  'Which users have outstanding payments?',
  'Show room occupancy summary',
  'How do I generate a GST invoice?',
];

const USER_PROMPTS = [
  'Show my bookings',
  'What is the check-in policy?',
  'How do I download my invoice?',
];

export default function ChatbotWidget() {
  const user = useSelector((state) => state.auth.user);
  const aiChatbotEnabled = useSelector((state) => state.siteSettings.aiChatbotEnabled);

  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  if (!user || !aiChatbotEnabled) {
    return null;
  }

  const role = String(user.role || '').toUpperCase();
  const isStaff = role === 'SUPER ADMIN' || role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'HOTEL_ADMIN' || role === 'HOTEL ADMIN';
  const prompts = isStaff ? ADMIN_PROMPTS : USER_PROMPTS;

  const handleSend = async (textOverride) => {
    const text = String(textOverride ?? input).trim();
    if (!text || sending) return;

    if (!textOverride) setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setSending(true);

    try {
      const res = await aiChatApi.sendMessage({ sessionId, message: text });
      if (res.data?.sessionId) setSessionId(res.data.sessionId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.data?.reply || 'No response received.',
          sources: res.data?.sources || [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err.response?.data?.message || 'Unable to reach AI assistant right now.',
          sources: [],
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleNewChat = () => {
    setSessionId(null);
    setMessages([]);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="chatbot-fab"
          onClick={() => setOpen(true)}
          aria-label="Open AI Support Chatbot"
          title="AI Support Assistant"
        >
          <Bot size={24} />
        </button>
      )}

      {open && (
        <div className="chatbot-drawer" role="dialog" aria-label="AI Support Assistant">
          <div className="chatbot-header">
            <div className="chatbot-header-title">
              <Sparkles size={18} />
              <span>AI Support Assistant</span>
            </div>
            <div className="chatbot-header-actions">
              <button type="button" onClick={handleNewChat} title="New chat" aria-label="New chat">
                <Plus size={17} />
              </button>
              <button type="button" onClick={() => setOpen(false)} title="Close" aria-label="Close">
                <X size={17} />
              </button>
            </div>
          </div>

          <div className="chatbot-messages">
            {messages.length === 0 ? (
              <div className="chatbot-empty">
                <div className="chatbot-prompts">
                  {prompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="chatbot-prompt-chip"
                      onClick={() => handleSend(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div key={idx} className={`chatbot-msg chatbot-msg-${msg.role}`}>
                  <div className="chatbot-bubble">
                    {msg.role === 'assistant' ? <FormattedMessage content={msg.content} /> : msg.content}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="chatbot-msg chatbot-msg-assistant">
                <div className="chatbot-bubble chatbot-typing">Thinking...</div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            className="chatbot-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
          >
            <input
              type="text"
              placeholder="Ask about software, policies, or bookings..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button type="submit" disabled={sending || !input.trim()} aria-label="Send message">
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
