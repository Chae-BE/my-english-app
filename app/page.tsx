"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Volume2, Sparkles, BookOpen, Layers, Gamepad2,
  Trash2, CheckCircle2, RotateCcw, Clock, Lock, Plus, Turtle
} from "lucide-react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;

type StudyItem = {
  id: string;
  created_at: string;
  category: "expression" | "vocabulary" | "grammar";
  english: string;
  korean: string;
  study_point: string;
  example_en: string;
  example_ko: string;
  mastery_level: number;
};

export default function EnglishStudioApp() {
  // PIN 인증 상태 (1104)
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);

  // 탭 상태: notes(필기&분석) | practice(암기&스피킹) | game(복습게임)
  const [activeTab, setActiveTab] = useState<"notes" | "practice" | "game">("notes");

  // 데이터 & 입력 상태
  const [items, setItems] = useState<StudyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [noteInput, setNoteInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // 암기 & 5초 스피킹 타이머 상태
  const [cardIndex, setCardIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [timerMode, setTimerMode] = useState(false);
  const [timeLeft, setTimeLeft] = useState(5);

  // 복습 게임 상태
  const [gameQueue, setGameQueue] = useState<StudyItem[]>([]);
  const [gameIdx, setGameIdx] = useState(0);
  const [gameOptions, setGameOptions] = useState<string[]>([]);
  const [gameScore, setGameScore] = useState(0);
  const [gameFeedback, setGameFeedback] = useState<"correct" | "wrong" | null>(null);
  const [gameFinished, setGameFinished] = useState(false);

  // 미국식 TTS 발음 재생 함수
  const speakUS = (text: string, slow = false) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = slow ? 0.72 : 0.98;
    const voices = window.speechSynthesis.getVoices();
    const usVoice = voices.find((v) => v.lang === "en-US" && v.name.includes("Google")) ||
                    voices.find((v) => v.lang === "en-US");
    if (usVoice) utterance.voice = usVoice;
    window.speechSynthesis.speak(utterance);
  };

  // 데이터 불러오기
  const fetchItems = async () => {
    if (!supabase) return;
    setLoading(true);
    const { data } = await supabase
      .from("study_items")
      .select("*")
      .order("created_at", { ascending: false });
    if (data) setItems(data);
    setLoading(false);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      if (localStorage.getItem("eng_pin_ok") === "true") {
        setIsUnlocked(true);
      }
      window.speechSynthesis?.getVoices();
    }
    fetchItems();
  }, []);

  // 5초 스피킹 타이머 로직
  useEffect(() => {
    if (activeTab !== "practice" || !timerMode || showAnswer || items.length === 0) return;
    if (timeLeft <= 0) {
      setShowAnswer(true);
      speakUS(items[cardIndex]?.english);
      return;
    }
    const timer = setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearTimeout(timer);
  }, [activeTab, timerMode, timeLeft, showAnswer, cardIndex, items]);

  // PIN 확인 핸들러
  const handlePinDigit = (digit: string) => {
    if (pinInput.length >= 4) return;
    const next = pinInput + digit;
    setPinInput(next);
    setPinError(false);
    if (next.length === 4) {
      if (next === "1104") {
        setIsUnlocked(true);
        localStorage.setItem("eng_pin_ok", "true");
      } else {
        setPinError(true);
        setTimeout(() => setPinInput(""), 500);
      }
    }
  };

  // AI 필기 분석 및 DB 저장
  const handleAnalyzeAndSave = async () => {
    if (!noteInput.trim() || !supabase) return;
    setAnalyzing(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: noteInput }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      if (data.items && Array.isArray(data.items)) {
        const toInsert = data.items.map((item: any) => ({
          category: ["expression", "vocabulary", "grammar"].includes(item.category)
            ? item.category
            : "expression",
          english: item.english,
          korean: item.korean,
          study_point: item.study_point || "",
          example_en: item.example_en || "",
          example_ko: item.example_ko || "",
          mastery_level: 0,
        }));
        await supabase.from("study_items").insert(toInsert);
        setNoteInput("");
        await fetchItems();
      }
    } catch (err: any) {
      alert("분석 오류: " + err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  // 암기 상태 업데이트
  const updateMastery = async (id: string, level: number) => {
    if (!supabase) return;
    await supabase.from("study_items").update({ mastery_level: level }).eq("id", id);
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, mastery_level: level } : it)));
    nextCard();
  };

  const deleteItem = async (id: string) => {
    if (!supabase || !confirm("이 학습 카드를 삭제할까요?")) return;
    await supabase.from("study_items").delete().eq("id", id);
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const nextCard = () => {
    setShowAnswer(false);
    setTimeLeft(5);
    setCardIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
  };

  // 복습 게임 시작
  const startGame = () => {
    if (items.length < 2) {
      alert("게임을 시작하려면 최소 2개 이상의 학습 카드가 필요합니다!");
      return;
    }
    const shuffled = [...items].sort(() => Math.random() - 0.5).slice(0, 10);
    setGameQueue(shuffled);
    setGameIdx(0);
    setGameScore(0);
    setGameFinished(false);
    setGameFeedback(null);
    setupQuestion(shuffled[0], items);
  };

  const setupQuestion = (target: StudyItem, all: StudyItem[]) => {
    const distractors = all
      .filter((it) => it.id !== target.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((it) => it.english);
    const options = [...distractors, target.english].sort(() => Math.random() - 0.5);
    setGameOptions(options);
    speakUS(target.english);
  };

  const handleGameChoice = (chosen: string) => {
    if (gameFeedback) return;
    const current = gameQueue[gameIdx];
    const isCorrect = chosen === current.english;
    setGameFeedback(isCorrect ? "correct" : "wrong");
    if (isCorrect) setGameScore((s) => s + 1);
    speakUS(current.english);

    setTimeout(() => {
      setGameFeedback(null);
      if (gameIdx + 1 >= gameQueue.length) {
        setGameFinished(true);
      } else {
        const nextIdx = gameIdx + 1;
        setGameIdx(nextIdx);
        setupQuestion(gameQueue[nextIdx], items);
      }
    }, 1100);
  };

  // 잠금 화면 (PIN: 1104)
  if (!isUnlocked) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-6">
        <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-200 w-full max-w-xs text-center">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-1">My English Studio</h1>
          <p className="text-sm text-slate-500 mb-6">비밀번호 4자리를 입력하세요</p>

          <div className="flex justify-center gap-3 mb-6">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`w-3.5 h-3.5 rounded-full transition-all ${
                  pinError
                    ? "bg-red-500 animate-bounce"
                    : pinInput.length > i
                    ? "bg-blue-600 scale-110"
                    : "bg-slate-200"
                }`}
              />
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "←"].map((key, idx) => (
              <button
                key={idx}
                disabled={!key}
                onClick={() => (key === "←" ? setPinInput((p) => p.slice(0, -1)) : handlePinDigit(key))}
                className={`h-14 rounded-2xl text-lg font-semibold transition active:scale-95 ${
                  !key
                    ? "invisible"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-800"
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const badgeLabel: Record<string, { text: string; color: string }> = {
    expression: { text: "회화 표현", color: "bg-blue-50 text-blue-700 border-blue-200" },
    vocabulary: { text: "핵심 단어", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    grammar: { text: "문법/실수교정", color: "bg-amber-50 text-amber-700 border-amber-200" },
  };

  return (
    <div className="max-w-2xl mx-auto px-4 pt-6">
      {/* 상단 헤더 */}
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">My English Studio</h1>
          <p className="text-xs text-slate-500">총 {items.length}개의 표현 저장됨 · US 발음</p>
        </div>
        <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
          암기완료 {items.filter((i) => i.mastery_level === 2).length}개
        </span>
      </header>

      {/* 탭 1: 필기 & AI 자동 분석 */}
      {activeTab === "notes" && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
            <label className="block text-sm font-semibold text-slate-800 mb-2">
              학원 필기 메모 또는 공부할 문장 붙여넣기
            </label>
            <textarea
              rows={4}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="예: take it for granted 당연하게 여기다 / I'm looking forward to meet you(틀린문장) / call it a day 오늘 일 마무리하자"
              className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50"
            />
            <button
              onClick={handleAnalyzeAndSave}
              disabled={analyzing || !noteInput.trim()}
              className="mt-3 w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
            >
              <Sparkles className="w-4 h-4" />
              {analyzing ? "AI가 뜻·문법·공부 포인트 분석 중..." : "AI 자동 정리 & DB 저장하기"}
            </button>
          </div>

          {/* 저장된 카드 리스트 (클릭 시 뜻과 발음 노출) */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-700 px-1">
              저장된 학습 노트 (문장을 클릭하면 뜻·포인트가 열립니다)
            </h2>
            {loading ? (
              <p className="text-center text-sm text-slate-400 py-8">불러오는 중...</p>
            ) : items.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300 text-slate-400 text-sm">
                아직 저장된 노트가 없어요. 위 입력창에 메모를 넣어보세요!
              </div>
            ) : (
              items.map((item) => {
                const isOpen = expandedId === item.id;
                const badge = badgeLabel[item.category] || badgeLabel.expression;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setExpandedId(isOpen ? null : item.id);
                      if (!isOpen) speakUS(item.english);
                    }}
                    className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 cursor-pointer hover:border-blue-300 transition"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${badge.color}`}>
                            {badge.text}
                          </span>
                          {item.mastery_level === 2 && (
                            <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> 암기완료
                            </span>
                          )}
                        </div>
                        <p className="text-base font-bold text-slate-900 leading-snug">{item.english}</p>
                      </div>

                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => speakUS(item.english, false)}
                          title="미국식 기본 발음"
                          className="p-2 rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-100"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => speakUS(item.english, true)}
                          title="느리게 듣기 (0.7배속)"
                          className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200"
                        >
                          <Turtle className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* 클릭 시 확장되는 뜻 & 공부 포인트 */}
                    {isOpen && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5 text-sm">
                        <p className="font-semibold text-blue-700">{item.korean}</p>
                        {item.study_point && (
                          <div className="bg-amber-50/70 border border-amber-200/70 p-3 rounded-xl text-slate-700 text-xs leading-relaxed">
                            <span className="font-bold text-amber-800 block mb-0.5">💡 공부 포인트</span>
                            {item.study_point}
                          </div>
                        )}
                        {item.example_en && (
                          <div className="bg-slate-50 p-3 rounded-xl text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-slate-800">{item.example_en}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  speakUS(item.example_en);
                                }}
                                className="text-blue-600 hover:underline flex items-center gap-1"
                              >
                                <Volume2 className="w-3.5 h-3.5" /> 예문 듣기
                              </button>
                            </div>
                            <p className="text-slate-500">{item.example_ko}</p>
                          </div>
                        )}
                        <div className="flex justify-end pt-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteItem(item.id);
                            }}
                            className="text-xs text-slate-400 hover:text-red-500 flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> 삭제
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 탭 2: 플래시카드 & 5초 스피킹 타이머 */}
      {activeTab === "practice" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-3.5 rounded-2xl border border-slate-200">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>5초 스피킹 타이머 모드</span>
            </div>
            <button
              onClick={() => {
                setTimerMode(!timerMode);
                setTimeLeft(5);
                setShowAnswer(false);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                timerMode ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {timerMode ? "ON (5초 제한)" : "OFF"}
            </button>
          </div>

          {items.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl text-center text-sm text-slate-400 border border-slate-200">
              먼저 [필기 & 분석] 탭에서 학습할 문장을 추가해 주세요!
            </div>
          ) : (
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200 min-h-[320px] flex flex-col justify-between">
              <div className="flex justify-between items-center text-xs text-slate-400">
                <span>카드 {cardIndex + 1} / {items.length}</span>
                {timerMode && !showAnswer && (
                  <span className="text-red-500 font-bold text-sm animate-pulse">⏱ {timeLeft}초 내로 말해보세요!</span>
                )}
              </div>

              <div className="my-8 text-center space-y-4">
                <p className="text-lg font-bold text-slate-800">{items[cardIndex]?.korean}</p>

                {showAnswer ? (
                  <div className="pt-4 border-t border-slate-100 space-y-3 animate-fadeIn">
                    <p className="text-xl font-extrabold text-blue-600">{items[cardIndex]?.english}</p>
                    <div className="flex justify-center gap-2">
                      <button
                        onClick={() => speakUS(items[cardIndex]?.english, false)}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold flex items-center gap-1"
                      >
                        <Volume2 className="w-4 h-4" /> 원어민 발음
                      </button>
                      <button
                        onClick={() => speakUS(items[cardIndex]?.english, true)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1"
                      >
                        <Turtle className="w-4 h-4" /> 느리게
                      </button>
                    </div>
                    {items[cardIndex]?.study_point && (
                      <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl">
                        {items[cardIndex]?.study_point}
                      </p>
                    )}
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setShowAnswer(true);
                      speakUS(items[cardIndex]?.english);
                    }}
                    className="mt-4 px-6 py-3 rounded-2xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition"
                  >
                    정답 & 발음 확인하기
                  </button>
                )}
              </div>

              {showAnswer && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => updateMastery(items[cardIndex].id, 1)}
                    className="py-3 rounded-xl bg-amber-50 text-amber-800 font-semibold text-sm border border-amber-200"
                  >
                    😅 아직 헷갈려요
                  </button>
                  <button
                    onClick={() => updateMastery(items[cardIndex].id, 2)}
                    className="py-3 rounded-xl bg-emerald-600 text-white font-semibold text-sm"
                  >
                    😎 완벽히 외웠어요!
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 탭 3: 종합 복습 퀴즈 게임 */}
      {activeTab === "game" && (
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
          {gameQueue.length === 0 ? (
            <div className="text-center py-10 space-y-4">
              <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
                <Gamepad2 className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">스피드 회화 복습 퀴즈</h2>
              <p className="text-sm text-slate-500">
                저장된 단어·문장·문법 노트를 무작위로 섞어<br />한국어 뜻에 맞는 영어 표현을 빠르게 고르는 게임입니다.
              </p>
              <button
                onClick={startGame}
                className="px-6 py-3 rounded-2xl bg-blue-600 text-white font-bold text-sm hover:bg-blue-700 transition"
              >
                복습 게임 시작하기
              </button>
            </div>
          ) : gameFinished ? (
            <div className="text-center py-10 space-y-4">
              <p className="text-4xl font-black text-blue-600">
                {gameScore} / {gameQueue.length}
              </p>
              <h3 className="text-lg font-bold text-slate-900">복습 라운드 완료!</h3>
              <p className="text-sm text-slate-500">틀린 표현은 [필기 & 분석] 탭에서 발음을 다시 들어보세요.</p>
              <button
                onClick={startGame}
                className="px-6 py-3 rounded-2xl bg-slate-900 text-white font-semibold text-sm inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> 한 판 더 하기
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex justify-between items-center text-xs font-semibold text-slate-500">
                <span>문제 {gameIdx + 1} / {gameQueue.length}</span>
                <span>점수: {gameScore}점</span>
              </div>
              <div className="p-4 bg-slate-50 rounded-2xl text-center">
                <p className="text-xs text-slate-400 mb-1">다음 뜻에 맞는 영어 표현은?</p>
                <p className="text-lg font-bold text-slate-900">{gameQueue[gameIdx]?.korean}</p>
              </div>
              <div className="space-y-2.5">
                {gameOptions.map((opt, idx) => {
                  const isCorrect = opt === gameQueue[gameIdx]?.english;
                  let btnStyle = "bg-white border-slate-200 hover:border-blue-400 text-slate-800";
                  if (gameFeedback) {
                    if (isCorrect) btnStyle = "bg-emerald-50 border-emerald-500 text-emerald-800 font-bold";
                    else btnStyle = "bg-slate-50 border-slate-200 text-slate-400";
                  }
                  return (
                    <button
                      key={idx}
                      onClick={() => handleGameChoice(opt)}
                      className={`w-full p-4 rounded-2xl border text-left text-sm transition ${btnStyle}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 하단 고정 내비게이션 바 (폰/아이패드 최적화) */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-4 py-2 flex justify-around items-center z-50">
        <button
          onClick={() => setActiveTab("notes")}
          className={`flex flex-col items-center gap-1 py-1 px-4 rounded-xl text-xs font-semibold ${
            activeTab === "notes" ? "text-blue-600" : "text-slate-400"
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span>필기 & 분석</span>
        </button>
        <button
          onClick={() => {
            setActiveTab("practice");
            setTimeLeft(5);
            setShowAnswer(false);
          }}
          className={`flex flex-col items-center gap-1 py-1 px-4 rounded-xl text-xs font-semibold ${
            activeTab === "practice" ? "text-blue-600" : "text-slate-400"
          }`}
        >
          <Layers className="w-5 h-5" />
          <span>암기 & 타이머</span>
        </button>
        <button
          onClick={() => setActiveTab("game")}
          className={`flex flex-col items-center gap-1 py-1 px-4 rounded-xl text-xs font-semibold ${
            activeTab === "game" ? "text-blue-600" : "text-slate-400"
          }`}
        >
          <Gamepad2 className="w-5 h-5" />
          <span>복습 게임</span>
        </button>
      </nav>
    </div>
  );
}
