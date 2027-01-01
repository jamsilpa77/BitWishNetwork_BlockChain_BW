import { IRoadmapConfig, IRoadmapStepConfig } from '../models/SystemConfig';

type TargetLang = 'en' | 'ja' | 'zh';
type StepField = keyof IRoadmapStepConfig;

const TARGET_LANGS: TargetLang[] = ['en', 'ja', 'zh'];
const STEP_FIELDS: StepField[] = [
    'title',
    'date',
    'desc',
    'tooltipTitle',
    'tooltipSubtitle',
    'tooltipContent'
];

export interface ITranslateRoadmapResult {
    roadmap: IRoadmapConfig;
    provider: 'GOOGLE_TRANSLATE' | 'DEEPL' | 'OPENAI' | 'GOOGLE_FREE' | 'MYMEMORY_FREE' | 'FALLBACK_KO';
    fallbackUsed: boolean;
    message: string;
}

interface FlatItem {
    stepKey: string;
    fieldKey: StepField;
    text: string;
}

function cloneLangMap(
    source?: Record<string, IRoadmapStepConfig>
): Record<string, IRoadmapStepConfig> {
    const result: Record<string, IRoadmapStepConfig> = {};
    if (!source || typeof source !== 'object') return result;
    for (const [stepKey, stepVal] of Object.entries(source)) {
        if (stepVal && typeof stepVal === 'object') {
            result[stepKey] = { ...stepVal };
        }
    }
    return result;
}

function extractKoreanItems(koMap: Record<string, IRoadmapStepConfig>): FlatItem[] {
    const items: FlatItem[] = [];
    for (const [stepKey, stepVal] of Object.entries(koMap)) {
        if (!stepVal || typeof stepVal !== 'object') continue;
        for (const fieldKey of STEP_FIELDS) {
            const raw = stepVal[fieldKey];
            if (typeof raw === 'string' && raw.trim().length > 0) {
                items.push({ stepKey, fieldKey, text: raw });
            }
        }
    }
    return items;
}

function applyTranslatedItems(
    base: Record<string, IRoadmapStepConfig>,
    items: FlatItem[],
    translatedTexts: string[]
): Record<string, IRoadmapStepConfig> {
    const next = cloneLangMap(base);
    items.forEach((item, idx) => {
        const value = translatedTexts[idx];
        if (!next[item.stepKey]) {
            next[item.stepKey] = {};
        }
        next[item.stepKey][item.fieldKey] = typeof value === 'string' ? value : item.text;
    });
    return next;
}

function applyFallbackKoToEmptyFields(
    existingTarget: Record<string, IRoadmapStepConfig>,
    koMap: Record<string, IRoadmapStepConfig>
): Record<string, IRoadmapStepConfig> {
    const next = cloneLangMap(existingTarget);
    for (const [stepKey, koStep] of Object.entries(koMap)) {
        if (!koStep || typeof koStep !== 'object') continue;
        if (!next[stepKey]) {
            next[stepKey] = {};
        }
        for (const fieldKey of STEP_FIELDS) {
            const koVal = koStep[fieldKey];
            const curVal = next[stepKey][fieldKey];
            const isTargetEmpty = typeof curVal !== 'string' || curVal.trim().length === 0;
            if (typeof koVal === 'string' && koVal.trim().length > 0 && isTargetEmpty) {
                next[stepKey][fieldKey] = koVal;
            }
        }
    }
    return next;
}

async function translateViaGoogle(texts: string[], target: TargetLang, apiKey: string): Promise<string[]> {
    const googleTarget = target === 'zh' ? 'zh-CN' : target;
    const res = await fetch(
        `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                q: texts,
                source: 'ko',
                target: googleTarget,
                format: 'text'
            })
        }
    );
    if (!res.ok) {
        throw new Error(`Google Translate HTTP ${res.status}`);
    }
    const json: any = await res.json();
    const list: any[] = json?.data?.translations || [];
    if (list.length !== texts.length) {
        throw new Error('Google Translate 응답 개수 불일치');
    }
    return list.map((item) => String(item?.translatedText ?? ''));
}

async function translateViaDeepL(texts: string[], target: TargetLang, apiKey: string): Promise<string[]> {
    const isFree = apiKey.endsWith(':fx');
    const endpoint = isFree
        ? 'https://api-free.deepl.com/v2/translate'
        : 'https://api.deepl.com/v2/translate';
    const deeplTarget = target === 'en' ? 'EN' : target === 'ja' ? 'JA' : 'ZH';

    const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `DeepL-Auth-Key ${apiKey}`
        },
        body: JSON.stringify({
            text: texts,
            source_lang: 'KO',
            target_lang: deeplTarget
        })
    });
    if (!res.ok) {
        throw new Error(`DeepL HTTP ${res.status}`);
    }
    const json: any = await res.json();
    const list: any[] = json?.translations || [];
    if (list.length !== texts.length) {
        throw new Error('DeepL 응답 개수 불일치');
    }
    return list.map((item) => String(item?.text ?? ''));
}

async function translateViaOpenAI(texts: string[], target: TargetLang, apiKey: string): Promise<string[]> {
    const langName = target === 'en' ? 'English' : target === 'ja' ? 'Japanese' : 'Simplified Chinese';
    const model = process.env.OPENAI_TRANSLATE_MODEL || 'gpt-4o-mini';

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
                {
                    role: 'system',
                    content: `You are a professional translator. Translate each Korean string in the input array into ${langName}. Preserve technical terms (BitWishNetwork, BW, KYC, P2P, Mainnet, Testnet, ECDSA, ML-DSA-65, HYBRID) and line breaks. Return strictly JSON: {"translations": ["...", ...]}.`
                },
                {
                    role: 'user',
                    content: JSON.stringify({ texts })
                }
            ]
        })
    });
    if (!res.ok) {
        throw new Error(`OpenAI HTTP ${res.status}`);
    }
    const json: any = await res.json();
    const content = json?.choices?.[0]?.message?.content;
    const parsed = JSON.parse(String(content || '{}'));
    const list: any[] = parsed?.translations || [];
    if (!Array.isArray(list) || list.length !== texts.length) {
        throw new Error('OpenAI 번역 응답 개수 불일치');
    }
    return list.map((item) => String(item ?? ''));
}

async function translateViaFreeGoogleGtx(texts: string[], target: TargetLang): Promise<string[]> {
    const tl = target === 'zh' ? 'zh-CN' : target;
    const results: string[] = [];
    for (const text of texts) {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ko&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
        const res = await fetch(url, {
            method: 'GET',
            headers: { 'User-Agent': 'BitWishNetwork-RoadmapTranslator/1.0' }
        });
        if (!res.ok) {
            throw new Error(`Google Free GTX HTTP ${res.status}`);
        }
        const data: any = await res.json();
        const segments: any[] = Array.isArray(data?.[0]) ? data[0] : [];
        const translated = segments.map((seg) => String(seg?.[0] ?? '')).join('').trim();
        if (!translated) {
            throw new Error('Google Free GTX 빈 응답');
        }
        results.push(translated);
    }
    return results;
}

async function translateViaMyMemory(texts: string[], target: TargetLang): Promise<string[]> {
    const langPair = `ko|${target === 'zh' ? 'zh-CN' : target}`;
    const results: string[] = [];
    for (const text of texts) {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langPair)}`;
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) {
            throw new Error(`MyMemory HTTP ${res.status}`);
        }
        const data: any = await res.json();
        const translated = String(data?.responseData?.translatedText ?? '').trim();
        if (!translated) {
            throw new Error('MyMemory 빈 응답');
        }
        results.push(translated);
    }
    return results;
}

/**
 * [공정 M-2] 한국어(ko) 로드맵 원문을 기준으로 영/일/중(en/ja/zh) 일괄 자동 번역
 * - 유료 API 키 우선순위: GOOGLE_TRANSLATE_API_KEY → DEEPL_API_KEY → OPENAI_API_KEY
 * - API 키 미설정 시: 별도 키 없이 동작하는 무료 번역(Google GTX → MyMemory)으로 즉시 자동 번역
 * - 네트워크 차단·외부 호출 실패 시에만 오류 중단 없이 한국어 원문 안전 폴백 처리
 */
export async function translateRoadmapFromKorean(
    payload: IRoadmapConfig,
    existing?: IRoadmapConfig | null
): Promise<ITranslateRoadmapResult> {
    const koMap = cloneLangMap(payload?.ko);
    const items = extractKoreanItems(koMap);

    const buildMergedBase = (lang: TargetLang): Record<string, IRoadmapStepConfig> => ({
        ...cloneLangMap(existing?.[lang]),
        ...cloneLangMap(payload?.[lang])
    });

    const googleKey = (process.env.GOOGLE_TRANSLATE_API_KEY || '').trim();
    const deeplKey = (process.env.DEEPL_API_KEY || '').trim();
    const openaiKey = (process.env.OPENAI_API_KEY || '').trim();

    const buildFallbackResult = (message: string): ITranslateRoadmapResult => {
        const roadmap: IRoadmapConfig = {
            ko: koMap,
            en: applyFallbackKoToEmptyFields(buildMergedBase('en'), koMap),
            ja: applyFallbackKoToEmptyFields(buildMergedBase('ja'), koMap),
            zh: applyFallbackKoToEmptyFields(buildMergedBase('zh'), koMap)
        };
        return {
            roadmap,
            provider: 'FALLBACK_KO',
            fallbackUsed: true,
            message
        };
    };

    if (items.length === 0) {
        return {
            roadmap: {
                ko: koMap,
                en: buildMergedBase('en'),
                ja: buildMergedBase('ja'),
                zh: buildMergedBase('zh')
            },
            provider: googleKey ? 'GOOGLE_TRANSLATE' : deeplKey ? 'DEEPL' : openaiKey ? 'OPENAI' : 'GOOGLE_FREE',
            fallbackUsed: false,
            message: '번역할 한국어 항목이 없어 현재 내용을 그대로 저장했습니다.'
        };
    }

    const texts = items.map((i) => i.text);

    // 1. 유료 공식 API 키가 설정된 경우 우선 사용
    if (googleKey || deeplKey || openaiKey) {
        const provider: 'GOOGLE_TRANSLATE' | 'DEEPL' | 'OPENAI' = googleKey
            ? 'GOOGLE_TRANSLATE'
            : deeplKey
                ? 'DEEPL'
                : 'OPENAI';

        try {
            const roadmap: IRoadmapConfig = { ko: koMap };
            for (const lang of TARGET_LANGS) {
                const translated = googleKey
                    ? await translateViaGoogle(texts, lang, googleKey)
                    : deeplKey
                        ? await translateViaDeepL(texts, lang, deeplKey)
                        : await translateViaOpenAI(texts, lang, openaiKey);
                roadmap[lang] = applyTranslatedItems(buildMergedBase(lang), items, translated);
            }

            return {
                roadmap,
                provider,
                fallbackUsed: false,
                message: '한국어 기준으로 영어·일본어·중국어 자동 번역 및 전체 저장이 완료되었습니다.'
            };
        } catch (err) {
            console.error(`[RoadmapTranslateService] ${provider} 번역 실패 (안전 폴백 적용):`, err);
            return buildFallbackResult(
                '외부 번역 API 호출 실패 — 한국어 원문을 저장하고 영/일/중 빈 항목만 안전 폴백 처리했습니다.'
            );
        }
    }

    // 2. API 키 미설정 시 무료 번역(Google GTX → MyMemory) 자동 시도
    try {
        const roadmap: IRoadmapConfig = { ko: koMap };
        for (const lang of TARGET_LANGS) {
            const translated = await translateViaFreeGoogleGtx(texts, lang);
            roadmap[lang] = applyTranslatedItems(buildMergedBase(lang), items, translated);
        }
        return {
            roadmap,
            provider: 'GOOGLE_FREE',
            fallbackUsed: false,
            message: '한국어 기준으로 영어·일본어·중국어 자동 번역 및 전체 저장이 완료되었습니다! (무료 자동 번역 적용)'
        };
    } catch (gtxErr) {
        console.warn('[RoadmapTranslateService] 무료 Google 번역 실패, MyMemory 재시도:', gtxErr);
    }

    try {
        const roadmap: IRoadmapConfig = { ko: koMap };
        for (const lang of TARGET_LANGS) {
            const translated = await translateViaMyMemory(texts, lang);
            roadmap[lang] = applyTranslatedItems(buildMergedBase(lang), items, translated);
        }
        return {
            roadmap,
            provider: 'MYMEMORY_FREE',
            fallbackUsed: false,
            message: '한국어 기준으로 영어·일본어·중국어 자동 번역 및 전체 저장이 완료되었습니다! (MyMemory 무료 번역 적용)'
        };
    } catch (mmErr) {
        console.error('[RoadmapTranslateService] MyMemory 무료 번역 실패 (안전 폴백 적용):', mmErr);
        return buildFallbackResult(
            '무료 번역 서버 연결 실패 — 한국어 원문을 저장하고 영/일/중 빈 항목만 안전 폴백 처리했습니다.'
        );
    }
}
