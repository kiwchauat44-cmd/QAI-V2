import { useState, useEffect, useRef } from 'react';
import { 
  Settings, 
  Send, 
  Trash2, 
  Copy, 
  RotateCcw, 
  Square, 
  ChevronDown, 
  ChevronUp,
  Brain,
  Zap,
  Target,
  Search,
  Globe,
  Code,
  Bug,
  Palette,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Menu,
  X,
  Plus,
  MessageSquare,
  History,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ReactMarkdown from 'react-markdown';
import { cn } from './lib/utils';
import { MODES, SUGGESTED_TOPICS } from './constants';
import { AppSettings, Message, QMode, ModeConfig, ChatSession } from './types';
import { streamGeminiChat, testGeminiConnection } from './lib/gemini';
import { streamOllamaChat, testOllamaConnection } from './lib/ollama';

const DEFAULT_SETTINGS: AppSettings = {
  backend: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-3-flash-preview',
  ollamaEndpoint: 'http://localhost:11434',
  ollamaModel: 'llama3',
};

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [currentMode, setCurrentMode] = useState<QMode>('auto');
  const [isModeBarOpen, setIsModeBarOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'general' | 'hub'>('general');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isLoading, setIsLoading] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const currentSession = sessions.find(s => s.id === currentSessionId) || null;
  const messages = currentSession?.messages || [];

  useEffect(() => {
    const savedSettings = localStorage.getItem('q_system_settings');
    if (savedSettings) {
      const parsed = JSON.parse(savedSettings);
      if (parsed.geminiModel && parsed.geminiModel.includes('1.5')) {
        parsed.geminiModel = 'gemini-3-flash-preview';
      }
      setSettings(parsed);
    }

    const savedSessions = localStorage.getItem('q_system_sessions');
    if (savedSessions) {
      const parsedSessions = JSON.parse(savedSessions);
      setSessions(parsedSessions);
      if (parsedSessions.length > 0) {
        setCurrentSessionId(parsedSessions[0].id);
      } else {
        createNewSession();
      }
    } else {
      createNewSession();
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('q_system_settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (sessions.length > 0) {
      localStorage.setItem('q_system_sessions', JSON.stringify(sessions));
    }
    scrollToBottom();
  }, [sessions]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const createNewSession = () => {
    const newSession: ChatSession = {
      id: Date.now().toString(),
      title: 'New Chat',
      messages: [],
      lastUpdated: Date.now(),
    };
    setSessions(prev => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
    setIsSidebarOpen(false);
  };

  const deleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('Delete this chat session?')) {
      const updated = sessions.filter(s => s.id !== id);
      setSessions(updated);
      if (currentSessionId === id) {
        if (updated.length > 0) {
          setCurrentSessionId(updated[0].id);
        } else {
          createNewSession();
        }
      }
    }
  };

  const autoRoute = (text: string): QMode => {
    const lower = text.toLowerCase();
    if (/(code|bug|error|api|repo|function|variable|syntax|debug|ไล่บั๊ก|โค้ด)/.test(lower)) {
      return lower.includes('bug') || lower.includes('error') || lower.includes('ไล่บั๊ก') ? 'debug' : 'code';
    }
    if (/(วางแผน|roadmap|ขั้นตอน|plan|strategy|step)/.test(lower)) {
      return 'core';
    }
    if (/(ux|ui|flow|หน้าจอ|design|interface|user experience|ออกแบบ)/.test(lower)) {
      return 'ux';
    }
    if (/(เปรียบเทียบ|ทางเลือก|วิเคราะห์|compare|analyze|pros and cons|วิเคราะห์ลึก)/.test(lower)) {
      return 'deep';
    }
    if (/(สรุปเร็ว|ด่วน|velocity|fast|quick|summary|สรุป)/.test(lower)) {
      return 'velocity';
    }
    return 'core';
  };

  const handleSend = async (overrideInput?: string) => {
    const text = overrideInput || input;
    if (!text.trim() || isLoading || !currentSessionId) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      mode: currentMode,
      timestamp: Date.now(),
    };

    const pickedMode = currentMode === 'auto' ? autoRoute(text) : currentMode;
    const modeConfig = MODES[pickedMode];

    const assistantMessage: Message = {
      id: (Date.now() + 1).toString(),
      role: 'assistant',
      content: '',
      autoPickedMode: currentMode === 'auto' ? pickedMode : undefined,
      timestamp: Date.now(),
    };

    // Update session with user message and placeholder assistant message
    setSessions(prev => prev.map(s => {
      if (s.id === currentSessionId) {
        const newMessages = [...s.messages, userMessage, assistantMessage];
        return {
          ...s,
          messages: newMessages,
          title: s.messages.length === 0 ? text.slice(0, 30) + (text.length > 30 ? '...' : '') : s.title,
          lastUpdated: Date.now()
        };
      }
      return s;
    }));

    setInput('');
    setIsLoading(true);

    try {
      let fullContent = '';
      const chatHistory = messages.map(m => ({
        role: m.role === 'user' ? 'user' : (settings.backend === 'gemini' ? 'model' : 'assistant') as any,
        parts: settings.backend === 'gemini' ? [{ text: m.content }] : undefined,
        content: settings.backend === 'ollama' ? m.content : undefined,
      }));

      if (settings.backend === 'gemini') {
        const stream = streamGeminiChat(settings, modeConfig, chatHistory as any, text);
        for await (const chunk of stream) {
          fullContent += chunk;
          setSessions(prev => prev.map(s => {
            if (s.id === currentSessionId) {
              return {
                ...s,
                messages: s.messages.map(m => m.id === assistantMessage.id ? { ...m, content: fullContent } : m)
              };
            }
            return s;
          }));
        }
      } else {
        const stream = streamOllamaChat(settings, modeConfig, chatHistory as any, text);
        for await (const chunk of stream) {
          fullContent += chunk;
          setSessions(prev => prev.map(s => {
            if (s.id === currentSessionId) {
              return {
                ...s,
                messages: s.messages.map(m => m.id === assistantMessage.id ? { ...m, content: fullContent } : m)
              };
            }
            return s;
          }));
        }
      }
    } catch (error: any) {
      setSessions(prev => prev.map(s => {
        if (s.id === currentSessionId) {
          return {
            ...s,
            messages: s.messages.map(m => m.id === assistantMessage.id ? { ...m, content: `❌ Error: ${error.message}` } : m)
          };
        }
        return s;
      }));
    } finally {
      setIsLoading(false);
    }
  };

  const stopGeneration = () => {
    setIsLoading(false);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="flex flex-col h-screen max-w-md mx-auto relative overflow-hidden bg-black">
      {/* Sidebar Overlay */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.aside 
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            className="fixed inset-y-0 left-0 z-50 w-64 bg-card border-r border-white/10 p-4 flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-bold text-lg flex items-center gap-2">
                <History className="w-5 h-5 text-neon-pink" />
                History
              </h2>
              <button onClick={() => setIsSidebarOpen(false)} className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <button 
              onClick={createNewSession}
              className="w-full flex items-center justify-center gap-2 bg-neon-pink/10 border border-neon-pink/30 text-neon-pink font-bold py-3 rounded-xl mb-6 hover:bg-neon-pink/20 transition-all"
            >
              <Plus className="w-5 h-5" />
              New Chat
            </button>

            <div className="flex-1 overflow-y-auto space-y-2 no-scrollbar">
              {sessions.map(session => (
                <div 
                  key={session.id}
                  onClick={() => {
                    setCurrentSessionId(session.id);
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "group flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all border",
                    currentSessionId === session.id 
                      ? "bg-neon-pink/10 border-neon-pink/50 text-white" 
                      : "bg-white/5 border-transparent hover:bg-white/10 text-gray-400"
                  )}
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <MessageSquare className="w-4 h-4 flex-shrink-0" />
                    <span className="text-sm truncate">{session.title}</span>
                  </div>
                  <button 
                    onClick={(e) => deleteSession(session.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-500/20 rounded-lg text-red-500 transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="flex items-center justify-between p-4 border-b border-white/10 bg-black/50 backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsSidebarOpen(true)}
            className="p-2 hover:bg-white/10 rounded-lg transition-colors text-gray-400 mr-1"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-8 h-8 rounded-lg bg-neon-pink flex items-center justify-center shadow-[0_0_10px_rgba(255,0,127,0.5)]">
            <Brain className="w-5 h-5 text-white" />
          </div>
          <h1 className="font-bold text-lg tracking-tight">Input Layer 🧠💬</h1>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsSettingsOpen(true)}
            className="p-2 hover:bg-white/10 rounded-full transition-colors text-gray-400"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mode Bar */}
      <div className="bg-black/80 backdrop-blur-sm border-b border-white/5 z-10">
        <button 
          onClick={() => setIsModeBarOpen(!isModeBarOpen)}
          className="w-full flex items-center justify-between px-4 py-2 text-xs font-medium text-gray-400 hover:text-white transition-colors"
        >
          <div className="flex items-center gap-2">
            <span>Mode: {MODES[currentMode].name} {MODES[currentMode].emoji}</span>
            {currentMode === 'auto' && <span className="text-neon-pink text-[10px] uppercase font-bold">Smart Routing</span>}
          </div>
          {isModeBarOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        
        <AnimatePresence>
          {isModeBarOpen && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="flex gap-3 overflow-x-auto p-4 no-scrollbar">
                {(Object.values(MODES) as ModeConfig[]).map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => setCurrentMode(mode.id)}
                    className={cn(
                      "flex-shrink-0 w-28 p-3 rounded-xl border transition-all flex flex-col items-center gap-1 text-center",
                      currentMode === mode.id 
                        ? "bg-neon-pink/10 border-neon-pink shadow-[0_0_15px_rgba(255,0,127,0.2)]" 
                        : "bg-white/5 border-white/10 hover:border-white/20"
                    )}
                  >
                    <span className="text-2xl">{mode.emoji}</span>
                    <span className="text-[10px] font-bold uppercase tracking-wider">{mode.name}</span>
                    <span className="text-[9px] text-gray-500 leading-tight">{mode.thaiDescription}</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Chat Area */}
      <main className="flex-1 overflow-y-auto p-4 space-y-6 no-scrollbar pb-32">
        {messages.length === 0 && (
          <div className="h-full flex flex-col space-y-8 py-8">
            <div className="flex flex-col items-center justify-center text-center space-y-4 opacity-50">
              <Brain className="w-16 h-16 text-neon-pink animate-pulse" />
              <div>
                <p className="text-xl font-bold">Q-System Online</p>
                <p className="text-sm">ระบบคิดอะไร / พิมพ์คำถาม...</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-neon-pink uppercase tracking-widest ml-1">
                <Sparkles className="w-4 h-4" />
                Suggested Topics
              </div>
              <div className="grid grid-cols-1 gap-3">
                {SUGGESTED_TOPICS.map((topic, i) => (
                  <button
                    key={i}
                    onClick={() => handleSend(topic.prompt)}
                    className="glass-card text-left hover:border-neon-pink/30 hover:bg-neon-pink/5 transition-all group"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-white group-hover:text-neon-pink transition-colors">{topic.title}</span>
                      <ChevronDown className="w-4 h-4 text-gray-600 group-hover:text-neon-pink -rotate-90 transition-all" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        
        {messages.map((msg) => (
          <div key={msg.id} className={cn(
            "flex flex-col gap-2",
            msg.role === 'user' ? "items-end" : "items-start"
          )}>
            {msg.role === 'user' ? (
              <div className="bg-neon-pink text-white px-4 py-2 rounded-2xl rounded-tr-none max-w-[85%] shadow-lg">
                <p className="text-sm">{msg.content}</p>
                <div className="flex items-center gap-1 mt-1 opacity-70 text-[10px]">
                  <span>{MODES[msg.mode || 'core'].emoji} {MODES[msg.mode || 'core'].name}</span>
                </div>
              </div>
            ) : (
              <div className="w-full space-y-3">
                {msg.autoPickedMode && (
                  <div className="flex items-center gap-2 text-[10px] font-bold text-neon-pink uppercase tracking-widest ml-1">
                    <Zap className="w-3 h-3" />
                    Auto picked: {MODES[msg.autoPickedMode].name} ✅
                  </div>
                )}
                <div className="glass-card w-full">
                  <div className="markdown-body">
                    <ReactMarkdown>{msg.content}</ReactMarkdown>
                  </div>
                  
                  {msg.content && !isLoading && (
                    <div className="flex items-center gap-3 mt-4 pt-4 border-t border-white/5">
                      <button 
                        onClick={() => copyToClipboard(msg.content)}
                        className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-gray-400 flex items-center gap-1 text-[10px]"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                      <button 
                        onClick={() => handleSend(messages.find(m => m.id === (parseInt(msg.id) - 1).toString())?.content)}
                        className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-gray-400 flex items-center gap-1 text-[10px]"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </main>

      {/* Input Layer */}
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black via-black/90 to-transparent pt-10">
        <div className="relative group">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="ระบบคิดอะไร / พิมพ์คำถาม..."
            className="w-full bg-card border border-white/10 rounded-2xl p-4 pr-12 text-sm focus:outline-none focus:border-neon-pink/50 transition-all resize-none h-24 shadow-2xl"
          />
          <div className="absolute bottom-3 right-3 flex items-center gap-2">
            {isLoading ? (
              <button 
                onClick={stopGeneration}
                className="p-2 bg-red-500/20 text-red-500 rounded-xl hover:bg-red-500/30 transition-all"
              >
                <Square className="w-5 h-5 fill-current" />
              </button>
            ) : (
              <button 
                onClick={() => handleSend()}
                disabled={!input.trim()}
                className={cn(
                  "p-2 rounded-xl transition-all",
                  input.trim() ? "bg-neon-pink text-white shadow-lg shadow-neon-pink/20" : "bg-white/5 text-gray-600"
                )}
              >
                <Send className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
        
        <button 
          onClick={() => handleSend()}
          disabled={isLoading || !input.trim()}
          className="neon-pink-button w-full mt-3"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              Run Q-System 🚀
            </>
          )}
        </button>
      </div>

      {/* Settings Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="glass-card w-full max-w-sm space-y-6"
            >
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <Settings className="w-5 h-5 text-neon-pink" />
                  Settings
                </h2>
                <button onClick={() => setIsSettingsOpen(false)} className="text-gray-500 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex border-b border-white/10 mb-6">
                <button 
                  onClick={() => setActiveTab('general')}
                  className={cn(
                    "px-4 py-2 text-sm font-bold transition-colors relative",
                    activeTab === 'general' ? "text-neon-pink" : "text-gray-500 hover:text-gray-300"
                  )}
                >
                  General (ทั่วไป)
                  {activeTab === 'general' && <motion.div layoutId="activeTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-neon-pink" />}
                </button>
                <button 
                  onClick={() => setActiveTab('hub')}
                  className={cn(
                    "px-4 py-2 text-sm font-bold transition-colors relative",
                    activeTab === 'hub' ? "text-neon-pink" : "text-gray-500 hover:text-gray-300"
                  )}
                >
                  Model Hub (ศูนย์รวมโมเดล)
                  {activeTab === 'hub' && <motion.div layoutId="activeTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-neon-pink" />}
                </button>
              </div>

              {activeTab === 'general' ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-400 uppercase">Backend</label>
                    <select 
                      value={settings.backend}
                      onChange={(e) => setSettings({ ...settings, backend: e.target.value as any })}
                      className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:outline-none focus:border-neon-pink"
                    >
                      <option value="gemini">Gemini (Recommended)</option>
                      <option value="ollama">Ollama (Local)</option>
                    </select>
                  </div>

                  {settings.backend === 'gemini' ? (
                    <>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-gray-400 uppercase">Gemini API Key</label>
                        <input 
                          type="password"
                          value={settings.geminiApiKey}
                          onChange={(e) => setSettings({ ...settings, geminiApiKey: e.target.value })}
                          placeholder={process.env.GEMINI_API_KEY ? "Using System Key (Auto)" : "Enter your API key"}
                          className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:outline-none focus:border-neon-pink"
                        />
                        <p className="text-[10px] text-gray-500">
                          {process.env.GEMINI_API_KEY 
                            ? "✅ System key detected. You can leave this blank." 
                            : "Keys are stored locally in your browser."}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-gray-400 uppercase">Model</label>
                        <select 
                          value={settings.geminiModel}
                          onChange={(e) => setSettings({ ...settings, geminiModel: e.target.value })}
                          className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:outline-none focus:border-neon-pink"
                        >
                          <option value="gemini-3-flash-preview">Gemini 3 Flash (Fast & Smart)</option>
                          <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Lite (Ultra Fast)</option>
                          <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (Most Intelligent)</option>
                        </select>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-gray-400 uppercase">Ollama Endpoint</label>
                        <input 
                          type="text"
                          value={settings.ollamaEndpoint}
                          onChange={(e) => setSettings({ ...settings, ollamaEndpoint: e.target.value })}
                          placeholder="http://localhost:11434"
                          className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:outline-none focus:border-neon-pink"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-gray-400 uppercase">Model Name</label>
                        <input 
                          type="text"
                          value={settings.ollamaModel}
                          onChange={(e) => setSettings({ ...settings, ollamaModel: e.target.value })}
                          placeholder="llama3, qwen2.5, etc."
                          className="w-full bg-black border border-white/10 rounded-xl p-3 text-sm focus:outline-none focus:border-neon-pink"
                        />
                      </div>
                    </>
                  )}

                  <div className="pt-4 flex flex-col gap-3">
                    <button 
                      onClick={async () => {
                        const ok = settings.backend === 'gemini' 
                          ? await testGeminiConnection(settings.geminiApiKey, settings.geminiModel)
                          : await testOllamaConnection(settings.ollamaEndpoint);
                        alert(ok ? '✅ Connection Successful!' : '❌ Connection Failed: Please check your API Key or Endpoint');
                      }}
                      className="w-full bg-white/5 hover:bg-white/10 border border-white/10 py-3 rounded-xl text-sm font-bold transition-all"
                    >
                      Test Connection
                    </button>
                    <div className="flex gap-3">
                      <button 
                        onClick={() => {
                          if(confirm('Reset all settings to default?')) {
                            setSettings(DEFAULT_SETTINGS);
                            localStorage.removeItem('q_system_settings');
                          }
                        }}
                        className="flex-1 bg-red-500/10 text-red-500 border border-red-500/20 py-3 rounded-xl text-sm font-bold transition-all"
                      >
                        Reset
                      </button>
                      <button 
                        onClick={() => setIsSettingsOpen(false)}
                        className="flex-2 bg-neon-pink py-3 rounded-xl text-sm font-bold shadow-lg shadow-neon-pink/20 transition-all active:scale-95"
                      >
                        Save & Close
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                  <div className="bg-neon-pink/5 border border-neon-pink/20 rounded-xl p-4">
                    <h4 className="text-sm font-bold text-neon-pink mb-2 flex items-center gap-2">
                      <Globe className="w-4 h-4" /> Q-System Network Node
                    </h4>
                    <p className="text-xs text-gray-400 leading-relaxed">
                      You are currently connected to the Q-System Network (เครือข่ายคิวซิสเต็ม). This hub allows you to integrate various free and open-source AI models.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <label className="text-xs font-bold text-gray-400 uppercase tracking-wider">Available Free Nodes (โมเดลฟรีที่พร้อมใช้งาน)</label>
                    <div className="space-y-2">
                      {[
                        { name: "Gemini 3 Flash", provider: "Google", type: "Free Tier", status: "Online" },
                        { name: "Llama 3.1", provider: "Meta (via Ollama)", type: "Open Source", status: "Local" },
                        { name: "Mistral Nemo", provider: "Mistral (via Ollama)", type: "Open Source", status: "Local" },
                        { name: "Qwen 2.5", provider: "Alibaba (via Ollama)", type: "Open Source", status: "Local" },
                      ].map((node, i) => (
                        <div key={i} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                          <div>
                            <div className="text-sm font-bold">{node.name}</div>
                            <div className="text-[10px] text-gray-500">{node.provider} • {node.type}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={cn(
                              "w-2 h-2 rounded-full",
                              node.status === 'Online' ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]" : "bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]"
                            )} />
                            <span className="text-[10px] font-bold text-gray-400 uppercase">{node.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 bg-white/5 rounded-xl border border-white/5">
                    <h5 className="text-xs font-bold text-gray-300 mb-2">Network Integration (การเชื่อมต่อเครือข่าย)</h5>
                    <p className="text-[10px] text-gray-500 leading-relaxed">
                      To add more nodes, configure your local Ollama server or provide API keys for other supported providers. The Q-System automatically routes tasks to the most efficient node.
                    </p>
                  </div>
                  
                  <button 
                    onClick={() => setIsSettingsOpen(false)}
                    className="w-full bg-neon-pink py-3 rounded-xl text-sm font-bold shadow-lg shadow-neon-pink/20 transition-all active:scale-95"
                  >
                    Back to Chat
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
