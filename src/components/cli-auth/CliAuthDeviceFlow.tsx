import { useCallback, useEffect, useRef, useState } from "react";
import { cancelCliAuth, pollCliAuthStatus, sendCliAuthInput, startCliAuth } from "../../api";
import { useI18n } from "../../i18n";

const PROVIDER_LABELS: Record<string, string> = {
  claude: "Claude",
  codex: "Codex",
  gemini: "Gemini",
};

const FALLBACK_COMMANDS: Record<string, string> = {
  claude: "claude auth login",
  codex: "codex auth login",
  gemini: "gemini auth login",
};

interface CliAuthDeviceFlowProps {
  provider: "claude" | "codex" | "gemini";
  onSuccess: () => void;
  onCancel: () => void;
}

export default function CliAuthDeviceFlow({ provider, onSuccess, onCancel }: CliAuthDeviceFlowProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"starting" | "waiting" | "success" | "error">("starting");
  const [verificationUrl, setVerificationUrl] = useState<string | null>(null);
  const [deviceCode, setDeviceCode] = useState<string | null>(null);
  const [rawOutput, setRawOutput] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsInput, setNeedsInput] = useState(false);
  const [authCode, setAuthCode] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopped = useRef(false);

  useEffect(() => {
    return () => {
      stopped.current = true;
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, []);

  const startFlow = useCallback(async () => {
    stopped.current = false;
    setStatus("starting");
    setErrorMsg(null);
    setVerificationUrl(null);
    setDeviceCode(null);
    setRawOutput(null);
    setNeedsInput(false);
    setAuthCode("");
    setCodeSent(false);

    try {
      const result = await startCliAuth(provider);
      if (stopped.current) return;

      setSessionId(result.sessionId);
      setVerificationUrl(result.verificationUrl);
      setDeviceCode(result.deviceCode);
      setRawOutput(result.rawOutput);
      setNeedsInput(result.needsInput ?? false);
      setStatus("waiting");

      if (result.verificationUrl) {
        window.open(result.verificationUrl, "_blank");
      }

      // Start polling
      const poll = () => {
        if (stopped.current) return;
        pollTimer.current = setTimeout(async () => {
          if (stopped.current) return;
          try {
            const pollResult = await pollCliAuthStatus(provider, result.sessionId);
            if (stopped.current) return;

            // Update needsInput from poll result
            if (pollResult.needsInput) setNeedsInput(true);
            if (pollResult.rawOutput) setRawOutput(pollResult.rawOutput);

            if (pollResult.authenticated) {
              stopped.current = true;
              setStatus("success");
              setTimeout(onSuccess, 1500);
              return;
            }
            if (pollResult.status === "failed" || pollResult.status === "timeout") {
              stopped.current = true;
              setStatus("error");
              setErrorMsg(
                pollResult.error ||
                  (pollResult.status === "timeout"
                    ? t({
                        ko: "인증 시간이 초과되었습니다.",
                        en: "Authentication timed out.",
                        ja: "認証がタイムアウトしました。",
                        zh: "Authentication timed out.",
                        de: "Authentifizierung abgelaufen.",
                      })
                    : t({
                        ko: "인증에 실패했습니다.",
                        en: "Authentication failed.",
                        ja: "認証に失敗しました。",
                        zh: "Authentication failed.",
                        de: "Authentifizierung fehlgeschlagen.",
                      })),
              );
              return;
            }
          } catch (pollError) {
            console.error("[CliAuthDeviceFlow] poll error:", pollError);
          }
          poll();
        }, 3000);
      };
      poll();
    } catch (err) {
      if (stopped.current) return;
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [provider, onSuccess, t]);

  // Start on mount
  useEffect(() => {
    void startFlow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCancel = useCallback(async () => {
    stopped.current = true;
    if (pollTimer.current) clearTimeout(pollTimer.current);
    if (sessionId) {
      try {
        await cancelCliAuth(provider, sessionId);
      } catch {
        /* ok */
      }
    }
    onCancel();
  }, [provider, sessionId, onCancel]);

  const handleSubmitCode = useCallback(async () => {
    if (!sessionId || !authCode.trim()) return;
    setSendingCode(true);
    try {
      const result = await sendCliAuthInput(provider, sessionId, authCode.trim());
      if (!result.sent) {
        setErrorMsg(result.error ?? "Failed to send code");
      } else {
        setCodeSent(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingCode(false);
    }
  }, [provider, sessionId, authCode]);

  const label = PROVIDER_LABELS[provider] ?? provider;
  const showFallback = status === "waiting" && !verificationUrl && !deviceCode && !needsInput;

  return (
    <div className="space-y-4">
      {/* Starting spinner */}
      {status === "starting" && (
        <div className="flex items-center gap-3 py-4">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
          <span className="text-sm" style={{ color: "var(--th-text-secondary)" }}>
            {t({
              ko: `${label} 인증을 시작하고 있습니다...`,
              en: `Starting ${label} authentication...`,
              ja: `${label} 認証を開始しています...`,
              zh: `Starting ${label} authentication...`,
              de: `${label}-Authentifizierung wird gestartet...`,
            })}
          </span>
        </div>
      )}

      {/* Waiting state with URL and/or code */}
      {status === "waiting" && !showFallback && (
        <div className="space-y-3 rounded-xl border border-blue-500/30 bg-blue-900/20 p-4">
          {verificationUrl && (
            <>
              <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
                {t({
                  ko: "브라우저에서 인증을 완료한 후, 표시되는 코드를 아래에 입력하세요.",
                  en: "Complete authentication in your browser, then paste the code shown below.",
                  ja: "ブラウザで認証を完了し、表示されるコードを以下に入力してください。",
                  zh: "Complete authentication in your browser, then paste the code shown below.",
                  de: "Schließen Sie die Authentifizierung im Browser ab und fügen Sie den angezeigten Code unten ein.",
                })}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.open(verificationUrl, "_blank")}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
                >
                  {t({
                    ko: "브라우저에서 로그인",
                    en: "Sign in with Browser",
                    ja: "ブラウザでサインイン",
                    zh: "Sign in with Browser",
                    de: "Im Browser anmelden",
                  })}
                </button>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(verificationUrl)}
                  className="rounded border px-2 py-1.5 text-xs"
                  style={{ borderColor: "var(--th-border-strong)", color: "var(--th-text-secondary)" }}
                  title={verificationUrl}
                >
                  {t({
                    ko: "링크 복사",
                    en: "Copy Link",
                    ja: "リンクをコピー",
                    zh: "Copy Link",
                    de: "Link kopieren",
                  })}
                </button>
              </div>
            </>
          )}
          {deviceCode && (
            <div className="mt-2">
              <p className="mb-1 text-xs" style={{ color: "var(--th-text-secondary)" }}>
                {t({
                  ko: "이 코드를 인증 페이지에 입력하세요:",
                  en: "Enter this code on the verification page:",
                  ja: "このコードを認証ページに入力してください:",
                  zh: "Enter this code on the verification page:",
                  de: "Geben Sie diesen Code auf der Verifizierungsseite ein:",
                })}
              </p>
              <div className="flex items-center gap-3">
                <code
                  className="rounded-lg px-4 py-2 text-lg font-bold tracking-widest"
                  style={{ background: "var(--th-card-bg)", color: "var(--th-text-heading)" }}
                >
                  {deviceCode}
                </code>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(deviceCode)}
                  className="rounded border px-2 py-1 text-xs"
                  style={{ borderColor: "var(--th-border-strong)", color: "var(--th-text-secondary)" }}
                >
                  {t({ ko: "복사", en: "Copy", ja: "コピー", zh: "Copy", de: "Kopieren" })}
                </button>
              </div>
            </div>
          )}
          {needsInput && !codeSent && (
            <div className="mt-3 space-y-2">
              <p className="text-xs font-medium" style={{ color: "var(--th-text-secondary)" }}>
                {t({
                  ko: "브라우저에서 받은 인증 코드를 아래에 입력하세요:",
                  en: "Paste the authorization code from your browser:",
                  ja: "ブラウザから受け取った認証コードを以下に入力してください:",
                  zh: "Paste the authorization code from your browser:",
                  de: "Autorisierungscode aus dem Browser einfügen:",
                })}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={authCode}
                  onChange={(e) => setAuthCode(e.target.value)}
                  placeholder={t({
                    ko: "인증 코드 붙여넣기",
                    en: "Paste auth code here",
                    ja: "認証コードを貼り付け",
                    zh: "Paste auth code here",
                    de: "Auth-Code hier einfügen",
                  })}
                  autoFocus
                  className="flex-1 rounded border px-3 py-1.5 font-mono text-xs focus:border-blue-500 focus:outline-none"
                  style={{
                    background: "var(--th-input-bg)",
                    borderColor: "var(--th-input-border)",
                    color: "var(--th-text-primary)",
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && authCode.trim() && sessionId) {
                      void handleSubmitCode();
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={!authCode.trim() || sendingCode}
                  onClick={() => void handleSubmitCode()}
                  className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {sendingCode
                    ? t({
                        ko: "전송 중...",
                        en: "Sending...",
                        ja: "送信中...",
                        zh: "Sending...",
                        de: "Wird gesendet...",
                      })
                    : t({ ko: "제출", en: "Submit", ja: "送信", zh: "Submit", de: "Absenden" })}
                </button>
              </div>
            </div>
          )}
          {codeSent && (
            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-2">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
                  {t({
                    ko: "코드가 전송되었습니다. 인증 확인 중...",
                    en: "Code submitted. Verifying authentication...",
                    ja: "コードが送信されました。認証を確認中...",
                    zh: "Code submitted. Verifying authentication...",
                    de: "Code übermittelt. Authentifizierung wird überprüft...",
                  })}
                </p>
              </div>
              {rawOutput && (
                <pre
                  className="max-h-24 overflow-auto rounded-lg p-2 text-[10px] leading-relaxed"
                  style={{ background: "var(--th-card-bg)", color: "var(--th-text-muted)" }}
                >
                  {rawOutput}
                </pre>
              )}
            </div>
          )}
          {!needsInput && !codeSent && (
            <p className="animate-pulse text-xs" style={{ color: "var(--th-text-secondary)" }}>
              {t({
                ko: "인증 대기 중...",
                en: "Waiting for authorization...",
                ja: "認証待ち...",
                zh: "Waiting for authorization...",
                de: "Warte auf Autorisierung...",
              })}
            </p>
          )}
        </div>
      )}

      {/* Fallback: raw CLI output when no URL/code was parsed */}
      {showFallback && (
        <div className="space-y-3 rounded-xl border border-blue-500/30 bg-blue-900/20 p-4">
          <p className="text-xs" style={{ color: "var(--th-text-secondary)" }}>
            {t({
              ko: "인증 URL을 파싱할 수 없습니다. CLI 출력을 확인하세요:",
              en: "Could not parse verification URL. Check CLI output below:",
              ja: "認証URLを解析できませんでした。CLI出力を確認してください:",
              zh: "Could not parse verification URL. Check CLI output below:",
              de: "Verifizierungs-URL konnte nicht geparst werden. Prüfen Sie die CLI-Ausgabe:",
            })}
          </p>
          {rawOutput && (
            <pre
              className="max-h-40 overflow-auto rounded-lg p-3 text-xs"
              style={{ background: "var(--th-card-bg)", color: "var(--th-text-primary)" }}
            >
              {rawOutput}
            </pre>
          )}
          <p className="animate-pulse text-xs" style={{ color: "var(--th-text-secondary)" }}>
            {t({
              ko: "인증 대기 중...",
              en: "Waiting for authorization...",
              ja: "認証待ち...",
              zh: "Waiting for authorization...",
              de: "Warte auf Autorisierung...",
            })}
          </p>
        </div>
      )}

      {/* Success */}
      {status === "success" && (
        <div className="rounded-lg border border-green-500/20 bg-green-500/10 px-3 py-2 text-xs text-green-400">
          {t({
            ko: `${label} 인증 완료!`,
            en: `${label} authenticated successfully!`,
            ja: `${label} 認証完了！`,
            zh: `${label} authenticated successfully!`,
            de: `${label} erfolgreich authentifiziert!`,
          })}
        </div>
      )}

      {/* Error */}
      {status === "error" && (
        <div className="space-y-2">
          <div className="rounded-lg border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
          <button
            type="button"
            onClick={() => void startFlow()}
            className="rounded-lg border px-3 py-1.5 text-xs"
            style={{ borderColor: "var(--th-border)", color: "var(--th-text-secondary)" }}
          >
            {t({ ko: "다시 시도", en: "Try again", ja: "再試行", zh: "Try again", de: "Erneut versuchen" })}
          </button>
          <p className="mt-1 text-xs" style={{ color: "var(--th-text-muted)" }}>
            {t({
              ko: `또는 터미널에서 직접 실행하세요: ${FALLBACK_COMMANDS[provider]}`,
              en: `Or run directly in terminal: ${FALLBACK_COMMANDS[provider]}`,
              ja: `またはターミナルで直接実行してください: ${FALLBACK_COMMANDS[provider]}`,
              zh: `Or run directly in terminal: ${FALLBACK_COMMANDS[provider]}`,
              de: `Oder direkt im Terminal ausführen: ${FALLBACK_COMMANDS[provider]}`,
            })}
          </p>
        </div>
      )}

      {/* Cancel button (hidden on success) */}
      {status !== "success" && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="rounded-lg border px-3 py-2 text-xs"
            style={{ borderColor: "var(--th-border)", color: "var(--th-text-secondary)" }}
          >
            {t({ ko: "취소", en: "Cancel", ja: "キャンセル", zh: "Cancel", de: "Abbrechen" })}
          </button>
        </div>
      )}
    </div>
  );
}
