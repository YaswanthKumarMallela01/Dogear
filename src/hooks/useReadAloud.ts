import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  findStartingSentenceIndex,
  isSpeechSynthesisSupported,
  splitIntoSentences,
} from '../lib/speech';
import type { PageText } from '../types/domain';

export interface ActiveSpeechState {
  pageNumber: number;
  sentence: string;
}

interface UseReadAloudParams {
  pdfDoc: PDFDocumentProxy | null;
  totalPages: number;
  pageTextsRef: React.RefObject<Map<number, PageText>>;
  speechRate: number;
  speechVoiceUri: string | null;
  onTurnToPage: (pageNumber: number) => void;
}

export function useReadAloud({
  pdfDoc,
  totalPages,
  pageTextsRef,
  speechRate,
  speechVoiceUri,
  onTurnToPage,
}: UseReadAloudParams) {
  const supported = isSpeechSynthesisSupported();
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    supported ? window.speechSynthesis.getVoices() : [],
  );
  const [activeSpeech, setActiveSpeech] = useState<ActiveSpeechState | null>(null);

  const sessionRef = useRef(0);
  const rateRef = useRef(speechRate);
  const voiceUriRef = useRef(speechVoiceUri);
  const voicesRef = useRef(voices);
  const onTurnRef = useRef(onTurnToPage);

  useEffect(() => {
    rateRef.current = speechRate;
    voiceUriRef.current = speechVoiceUri;
    voicesRef.current = voices;
    onTurnRef.current = onTurnToPage;
  }, [onTurnToPage, speechRate, speechVoiceUri, voices]);

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      const next = window.speechSynthesis.getVoices();
      setVoices(next);
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [supported]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    if (supported) {
      window.speechSynthesis.cancel();
    }
    setStatus('idle');
    setActiveSpeech(null);
  }, [supported]);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      if (supported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  const getPageSentences = useCallback(
    async (pageNumber: number): Promise<string[]> => {
      const cached = pageTextsRef.current?.get(pageNumber);
      if (cached && cached.text.trim().length > 0) {
        return splitIntoSentences(cached.text);
      }

      if (!pdfDoc) return [];
      const page = await pdfDoc.getPage(pageNumber);
      try {
        const textContent = await page.getTextContent();
        const raw = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        return splitIntoSentences(raw);
      } finally {
        page.cleanup();
      }
    },
    [pageTextsRef, pdfDoc],
  );

  const speakSequence = useCallback(
    async (startPage: number, startSentenceSnippet?: string) => {
      if (!supported || !pdfDoc) return;

      sessionRef.current += 1;
      const mySession = sessionRef.current;
      window.speechSynthesis.cancel();

      setStatus('playing');

      let pageNumber = startPage;
      let firstPage = true;

      while (pageNumber <= totalPages && sessionRef.current === mySession) {
        const sentences = await getPageSentences(pageNumber);
        if (sessionRef.current !== mySession) return;

        if (sentences.length === 0) {
          pageNumber += 1;
          if (pageNumber <= totalPages) {
            onTurnRef.current(pageNumber);
          }
          firstPage = false;
          continue;
        }

        let startIndex = 0;
        if (firstPage && startSentenceSnippet) {
          startIndex = findStartingSentenceIndex(sentences, startSentenceSnippet);
        }
        firstPage = false;

        for (let idx = startIndex; idx < sentences.length; idx += 1) {
          if (sessionRef.current !== mySession) return;

          const sentence = sentences[idx];
          setActiveSpeech({ pageNumber, sentence });

          await new Promise<void>((resolve) => {
            const utterance = new SpeechSynthesisUtterance(sentence);
            utterance.rate = Math.min(2.5, Math.max(0.5, rateRef.current));
            const selectedVoice = voicesRef.current.find(
              (v) => v.voiceURI === voiceUriRef.current,
            );
            if (selectedVoice) {
              utterance.voice = selectedVoice;
            }
            utterance.onend = () => resolve();
            utterance.onerror = () => resolve();
            window.speechSynthesis.speak(utterance);
          });
        }

        if (sessionRef.current !== mySession) return;

        if (pageNumber < totalPages) {
          pageNumber += 1;
          onTurnRef.current(pageNumber);
          // Give page-turn animation a brief moment before speaking the next page.
          await new Promise((r) => setTimeout(r, 350));
        } else {
          break;
        }
      }

      if (sessionRef.current === mySession) {
        setStatus('idle');
        setActiveSpeech(null);
      }
    },
    [getPageSentences, pdfDoc, supported, totalPages],
  );

  const playFromPage = useCallback(
    (pageNumber: number) => {
      void speakSequence(pageNumber);
    },
    [speakSequence],
  );

  const playFromSelection = useCallback(
    (pageNumber: number, selectedText: string) => {
      void speakSequence(pageNumber, selectedText);
    },
    [speakSequence],
  );

  const pause = useCallback(() => {
    if (!supported || status !== 'playing') return;
    window.speechSynthesis.pause();
    setStatus('paused');
  }, [status, supported]);

  const resume = useCallback(() => {
    if (!supported || status !== 'paused') return;
    window.speechSynthesis.resume();
    setStatus('playing');
  }, [status, supported]);

  return {
    supported,
    status,
    voices,
    activeSpeech,
    playFromPage,
    playFromSelection,
    pause,
    resume,
    stop,
  };
}
