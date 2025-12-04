// app/index.tsx
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

/* ---------- 임시: AdMob 모듈이 문제일 때 플레이스홀더로 대체 ---------- */
const AdMobBanner: React.FC<any> = () => {
  return (
    <View style={{ padding: 8 }}>
      <Text style={{ fontSize: 12, color: "#888" }}>배너 광고 자리 (임시)</Text>
    </View>
  );
};
const AdMobInterstitial = {
  setAdUnitID: async () => {},
  requestAdAsync: async () => {},
  showAdAsync: async () => {},
};
const setTestDeviceIDAsync = async () => {};
/* ------------------------------------------------------------------ */

const STORAGE_KEYS = {
  RATE: "@hourly_rate",
  ENTRIES: "@work_entries",
  INCLUDE_WEEKLY: "@include_weekly",
};
const WEEKLY_HOUR_THRESHOLD = 15;

function formatDateKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}
function startOfMonthWeekday(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

/** Entry 타입 변경: 시간 기반(hour) 은 시작/종료 시각 저장 + 계산된 hours */
type Entry =
  | {
      mode: "hour";
      startHour: number;
      startMinute: number;
      endHour: number;
      endMinute: number;
      hours: number; // 소수 시간(예: 8.5)
      entryRate?: number | null;
    }
  | { mode: "daily"; dailyRate: number };

export default function Index() {
  // 달력 기준
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth()); // 0-based

  // 데이터
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [rate, setRate] = useState<string>("");
  const [rateNum, setRateNum] = useState<number>(0);
  const [includeWeekly, setIncludeWeekly] = useState<boolean>(false);

  // 모달 상태
  const [rateModalVisible, setRateModalVisible] = useState(false);
  const [dayModalVisible, setDayModalVisible] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  // 입력 폼 (날짜 모달) — 시작/종료 시간 필드로 변경
  const [inputMode, setInputMode] = useState<"hour" | "daily">("hour");
  const [startHour, setStartHour] = useState<string>(""); // "8"
  const [startMinute, setStartMinute] = useState<string>(""); // "30"
  const [endHour, setEndHour] = useState<string>(""); // "17"
  const [endMinute, setEndMinute] = useState<string>(""); // "0"
  const [inputDailyRate, setInputDailyRate] = useState<string>("");
  const [useGlobalRateForDay, setUseGlobalRateForDay] = useState<boolean>(true);

  // 복사/붙여넣기용 state
  const [copiedEntry, setCopiedEntry] = useState<Entry | null>(null);

  const saveCountRef = useRef<number>(0);

  useEffect(() => {
    setRateNum(Number(rate) || 0);
  }, [rate]);

  useEffect(() => {
    (async () => {
      try {
        const r = await AsyncStorage.getItem(STORAGE_KEYS.RATE);
        const e = await AsyncStorage.getItem(STORAGE_KEYS.ENTRIES);
        const incl = await AsyncStorage.getItem(STORAGE_KEYS.INCLUDE_WEEKLY);
        if (r) setRate(r);
        if (e) setEntries(JSON.parse(e));
        if (incl) setIncludeWeekly(incl === "true");
      } catch (err) {
        console.log("load error", err);
      }
    })();
  }, []);

  async function persistEntries(next: Record<string, Entry>) {
    setEntries(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.ENTRIES, JSON.stringify(next));
    } catch (err) {
      console.log(err);
    }
  }
  async function persistRate(next: string) {
    setRate(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.RATE, next.toString());
    } catch (err) {
      console.log(err);
    }
  }
  async function persistIncludeWeekly(val: boolean) {
    setIncludeWeekly(val);
    try {
      await AsyncStorage.setItem(
        STORAGE_KEYS.INCLUDE_WEEKLY,
        val ? "true" : "false"
      );
    } catch (err) {
      console.log(err);
    }
  }

  // 달력 그리드 생성
  function getMonthGrid() {
    const dim = daysInMonth(year, month);
    const startWeekday = startOfMonthWeekday(year, month); // 0=Sun
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= dim; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }

  function openDayModal(key: string) {
    const e = entries[key];
    setSelectedDateKey(key);
    if (e) {
      if (e.mode === "hour") {
        setInputMode("hour");
        setStartHour(String(e.startHour ?? ""));
        setStartMinute(String(e.startMinute ?? ""));
        setEndHour(String(e.endHour ?? ""));
        setEndMinute(String(e.endMinute ?? ""));
        setUseGlobalRateForDay(!(e as any).entryRate);
        setInputDailyRate("");
      } else {
        setInputMode("daily");
        setInputDailyRate(String((e as any).dailyRate ?? ""));
        setStartHour("");
        setStartMinute("");
        setEndHour("");
        setEndMinute("");
      }
    } else {
      setInputMode("hour");
      setStartHour("");
      setStartMinute("");
      setEndHour("");
      setEndMinute("");
      setInputDailyRate("");
      setUseGlobalRateForDay(true);
    }
    setDayModalVisible(true);
  }

  function closeDayModal() {
    setSelectedDateKey(null);
    setDayModalVisible(false);
  }

  function earningsForEntry(e?: Entry) {
    if (!e) return 0;
    if (e.mode === "daily") return e.dailyRate;
    const rateToUse =
      (e as any).entryRate && (e as any).entryRate > 0
        ? (e as any).entryRate
        : rateNum;
    return (e.hours || 0) * rateToUse;
  }

  function calculateTotalsForMonth() {
    const cells = getMonthGrid();
    const weeks: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

    let baseSum = 0;
    let weeklyBonus = 0;

    for (const week of weeks) {
      let weekHours = 0;
      let daysWorked = 0;
      for (const day of week) {
        if (!day) continue;
        const key = formatDateKey(day);
        const e = entries[key];
        if (e) {
          if (e.mode === "hour") {
            weekHours += e.hours || 0;
            if ((e.hours || 0) > 0) daysWorked++;
            baseSum += earningsForEntry(e);
          } else {
            baseSum += earningsForEntry(e);
            if ((e as any).dailyRate > 0) daysWorked++;
          }
        }
      }
      if (
        includeWeekly &&
        weekHours >= WEEKLY_HOUR_THRESHOLD &&
        daysWorked > 0
      ) {
        const avg = weekHours / daysWorked;
        weeklyBonus += avg * rateNum;
      }
    }
    return { baseSum, weeklyBonus, total: baseSum + weeklyBonus };
  }

  const totals = calculateTotalsForMonth();

  /* ---------- 핵심 변경: 시작/종료 시간으로 근무시간 계산 ---------- */
  function parseIntSafe(s: string) {
    const n = Number(s);
    return Number.isFinite(n) ? Math.floor(n) : NaN;
  }

  function computeHoursFromTimes(
    sH: number,
    sM: number,
    eH: number,
    eM: number
  ) {
    // 입력은 0<=hour<=23, 0<=minute<=59 (검증은 호출부에서)
    // 같은 날로 계산. 만약 end <= start 이면 다음날로 간주 (야간근무)
    const start = sH * 60 + sM;
    let end = eH * 60 + eM;
    let durationMin = end - start;
    if (durationMin <= 0) {
      // 다음날로 넘겼다고 가정
      durationMin = 24 * 60 - start + end;
    }
    return Math.round((durationMin / 60) * 100) / 100; // 소수 둘째 자리 반올림
  }
  /* --------------------------------------------------------------- */

  // ---------- 새로 추가된 복사/붙여넣기 관련 유틸/핸들러 ----------
  // 현재 모달 입력값(또는 이미 저장된 entries[selectedDateKey])를 Entry 형태로 만들어 반환
  function buildEntryFromInputs(): Entry | null {
    if (inputMode === "hour") {
      const sH = parseIntSafe(startHour);
      const sM = parseIntSafe(startMinute);
      const eH = parseIntSafe(endHour);
      const eM = parseIntSafe(endMinute);
      if ([sH, sM, eH, eM].some((v) => Number.isNaN(v))) {
        return null;
      }
      const hoursDecimal = computeHoursFromTimes(sH, sM, eH, eM);
      return {
        mode: "hour",
        startHour: sH,
        startMinute: sM,
        endHour: eH,
        endMinute: eM,
        hours: hoursDecimal,
        entryRate: useGlobalRateForDay
          ? undefined
          : Number(inputDailyRate) || 0,
      } as Entry;
    } else {
      const dr = Number(inputDailyRate) || 0;
      return { mode: "daily", dailyRate: dr } as Entry;
    }
  }

  function handleCopyCurrent() {
    // 우선 저장된 항목이 있으면 그것을 복사, 없으면 입력 중인 값을 복사 시도
    if (selectedDateKey && entries[selectedDateKey]) {
      setCopiedEntry(JSON.parse(JSON.stringify(entries[selectedDateKey])));
      Alert.alert("복사됨", "해당 근무 정보가 복사되었습니다.");
      return;
    }
    const built = buildEntryFromInputs();
    if (built) {
      setCopiedEntry(JSON.parse(JSON.stringify(built)));
      Alert.alert("복사됨", "입력 중인 근무 정보가 복사되었습니다.");
    } else {
      Alert.alert("복사 실패", "복사할 유효한 근무 정보가 없습니다.");
    }
  }

  async function handlePasteToCurrent() {
    if (!selectedDateKey) {
      Alert.alert("붙여넣기 실패", "날짜가 선택되어 있지 않습니다.");
      return;
    }
    if (!copiedEntry) {
      Alert.alert("붙여넣기 실패", "복사된 근무 정보가 없습니다.");
      return;
    }
    // deep copy
    const item = JSON.parse(JSON.stringify(copiedEntry)) as Entry;
    const next = { ...entries };
    next[selectedDateKey] = item;
    await persistEntries(next);
    Alert.alert("붙여넣기 완료", "복사된 근무 정보가 붙여넣어졌습니다.");
    // modal 닫고 달력에 반영되도록
    closeDayModal();
  }
  // ----------------------------------------------------------------

  async function saveDayEntry() {
    if (!selectedDateKey) return;

    if (inputMode === "hour") {
      // 유효성 검사
      const sH = parseIntSafe(startHour);
      const sM = parseIntSafe(startMinute);
      const eH = parseIntSafe(endHour);
      const eM = parseIntSafe(endMinute);
      if ([sH, sM, eH, eM].some((v) => Number.isNaN(v))) {
        return Alert.alert("입력 오류", "시와 분을 숫자로 입력해주세요.");
      }
      if (
        sH < 0 ||
        sH > 23 ||
        eH < 0 ||
        eH > 23 ||
        sM < 0 ||
        sM > 59 ||
        eM < 0 ||
        eM > 59
      ) {
        return Alert.alert(
          "입력 오류",
          "시간은 0~23, 분은 0~59 사이여야 합니다."
        );
      }

      const hoursDecimal = computeHoursFromTimes(sH, sM, eH, eM);
      if (hoursDecimal <= 0) {
        // 0시간이면 삭제 처리
        const next = { ...entries };
        delete next[selectedDateKey];
        await persistEntries(next);
        closeDayModal();
        return;
      }
      if (hoursDecimal > 24) {
        // 논리 오류 가능성 경고
        const proceed = await new Promise<boolean>((resolve) => {
          Alert.alert(
            "경고",
            "계산된 근무시간이 24시간을 초과합니다. 계속 저장할까요?",
            [
              { text: "취소", onPress: () => resolve(false), style: "cancel" },
              { text: "계속", onPress: () => resolve(true) },
            ]
          );
        });
        if (!proceed) return;
      }

      const next = { ...entries };
      next[selectedDateKey] = {
        mode: "hour",
        startHour: sH,
        startMinute: sM,
        endHour: eH,
        endMinute: eM,
        hours: hoursDecimal,
        entryRate: useGlobalRateForDay
          ? undefined
          : Number(inputDailyRate) || 0,
      } as Entry;
      await persistEntries(next);
    } else {
      const dr = Number(inputDailyRate) || 0;
      if (dr < 0)
        return Alert.alert("입력 오류", "일급은 0 이상으로 입력하세요.");
      const next = { ...entries };
      if (dr <= 0) delete next[selectedDateKey];
      else next[selectedDateKey] = { mode: "daily", dailyRate: dr } as Entry;
      await persistEntries(next);
    }

    closeDayModal();

    // 전면 광고 호출(플레이스홀더라서 동작 없음)
    saveCountRef.current += 1;
    try {
      if (saveCountRef.current % 4 === 0) {
        await AdMobInterstitial.setAdUnitID("test");
        await AdMobInterstitial.requestAdAsync({ servePersonalizedAds: true });
        await AdMobInterstitial.showAdAsync();
      }
    } catch (err) {
      console.log("Interstitial err", err);
    }
  }

  async function saveRateAndClose() {
    await persistRate(String(Number(rate) || 0));
    setRateModalVisible(false);
  }

  function changeMonth(delta: number) {
    let nm = month + delta;
    let ny = year;
    if (nm < 0) {
      nm = 11;
      ny -= 1;
    } else if (nm > 11) {
      nm = 0;
      ny += 1;
    }
    setMonth(nm);
    setYear(ny);
  }

  const cells = getMonthGrid();
  const monthName = new Date(year, month, 1).toLocaleString("ko-KR", {
    year: "numeric",
    month: "long",
  });

  return (
    <SafeAreaView style={styles.container}>
      {/* 임시 배너 자리 (AdMobBanner 대신) */}
      <View style={{ alignItems: "center", marginVertical: 8 }}>
        <AdMobBanner />
      </View>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <TouchableOpacity
            onPress={() => changeMonth(-1)}
            style={styles.navBtn}
          >
            <Text>◀</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{monthName}</Text>
          <TouchableOpacity
            onPress={() => changeMonth(1)}
            style={styles.navBtn}
          >
            <Text>▶</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.rateBtn}
          onPress={() => {
            // 시급 입력 버튼 누르면 시급 모달 오픈
            setRateModalVisible(true);
          }}
        >
          <Text style={{ color: "#fff" }}>시급 입력</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.weekHeader}>
        {["일", "월", "화", "수", "목", "금", "토"].map((w) => (
          <Text key={w} style={styles.weekDay}>
            {w}
          </Text>
        ))}
      </View>

      <FlatList
        data={cells}
        keyExtractor={(_, idx) => String(idx)}
        numColumns={7}
        renderItem={({ item }) => {
          if (!item) return <View style={styles.dayEmpty} />;
          const key = formatDateKey(item);
          const e = entries[key];
          const money = e ? earningsForEntry(e) : 0;
          const isToday = key === formatDateKey(new Date());
          return (
            <TouchableOpacity
              activeOpacity={0.7}
              style={[styles.dayCell, isToday && styles.today]}
              onPress={() => openDayModal(key)}
            >
              <Text style={styles.dayNum}>{item.getDate()}</Text>
              <Text style={styles.moneyText}>
                {money ? `${Math.round(money).toLocaleString()}원` : ""}
              </Text>
              {e &&
                (e.mode === "hour" ? (
                  <Text style={styles.subText}>
                    {`${String((e as any).startHour).padStart(2, "0")}:${String(
                      (e as any).startMinute
                    ).padStart(2, "0")}`}{" "}
                    +{`${""}`} {/* placeholder to keep typescript happy */}
                    {` - ${String((e as any).endHour).padStart(
                      2,
                      "0"
                    )}:${String((e as any).endMinute).padStart(2, "0")} (${
                      (e as any).hours
                    }h)`}
                  </Text>
                ) : (
                  <Text style={styles.subText}>일급</Text>
                ))}
            </TouchableOpacity>
          );
        }}
      />

      <View style={styles.summary}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text>주휴수당 포함</Text>
            <Switch
              value={includeWeekly}
              onValueChange={(v) => persistIncludeWeekly(v)}
            />
          </View>
          <Text>
            시급: {rateNum ? `${rateNum.toLocaleString()}원` : "미설정"}
          </Text>
        </View>

        <View style={{ marginTop: 8 }}>
          <Text style={{ fontWeight: "700", marginTop: 6 }}>
            기본 합계: {Math.round(totals.baseSum).toLocaleString()}원
          </Text>
          {includeWeekly && (
            <Text>
              주휴 합계: {Math.round(totals.weeklyBonus).toLocaleString()}원
            </Text>
          )}
          <Text style={{ fontWeight: "700", marginTop: 6 }}>
            이번달 총 금액: {Math.round(totals.total).toLocaleString()}원
          </Text>
        </View>
      </View>

      {/* ====== 시급 모달 ====== */}
      <Modal visible={rateModalVisible} transparent animationType="slide">
        <View style={styles.modalWrap}>
          <View style={styles.modalBox}>
            <Text style={{ fontSize: 18, marginBottom: 8 }}>
              시급 입력 (원)
            </Text>
            <TextInput
              keyboardType="numeric"
              value={rate}
              onChangeText={setRate}
              style={styles.input}
              placeholder="예: 10000"
            />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                marginTop: 12,
              }}
            >
              <TouchableOpacity
                onPress={() => setRateModalVisible(false)}
                style={styles.modalBtn}
              >
                <Text>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={saveRateAndClose}
                style={[styles.modalBtn, { backgroundColor: "#2b8aef" }]}
              >
                <Text style={{ color: "#fff" }}>저장</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ====== 날짜 입력 모달 (시작/종료 입력) ====== */}
      <Modal visible={dayModalVisible} transparent animationType="slide">
        <View style={styles.modalWrap}>
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <View style={styles.modalBox}>
              <Text style={{ fontSize: 18, marginBottom: 8 }}>
                {selectedDateKey ?? ""} - 근무 입력
              </Text>

              <View style={{ flexDirection: "row", marginBottom: 8 }}>
                <TouchableOpacity
                  onPress={() => setInputMode("hour")}
                  style={[
                    styles.modeBtn,
                    inputMode === "hour" && styles.modeBtnActive,
                  ]}
                >
                  <Text style={inputMode === "hour" ? { color: "#fff" } : {}}>
                    시간(시급)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setInputMode("daily")}
                  style={[
                    styles.modeBtn,
                    inputMode === "daily" && styles.modeBtnActive,
                  ]}
                >
                  <Text style={inputMode === "daily" ? { color: "#fff" } : {}}>
                    일급
                  </Text>
                </TouchableOpacity>
              </View>

              {inputMode === "hour" ? (
                <>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text>시작 시간</Text>
                      <View style={{ flexDirection: "row" }}>
                        <TextInput
                          keyboardType="numeric"
                          value={startHour}
                          onChangeText={setStartHour}
                          style={[styles.input, { flex: 1 }]}
                          placeholder="시 (0~23)"
                        />
                        <TextInput
                          keyboardType="numeric"
                          value={startMinute}
                          onChangeText={setStartMinute}
                          style={[styles.input, { flex: 1, marginLeft: 8 }]}
                          placeholder="분 (0~59)"
                        />
                      </View>
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text>종료 시간</Text>
                      <View style={{ flexDirection: "row" }}>
                        <TextInput
                          keyboardType="numeric"
                          value={endHour}
                          onChangeText={setEndHour}
                          style={[styles.input, { flex: 1 }]}
                          placeholder="시 (0~23)"
                        />
                        <TextInput
                          keyboardType="numeric"
                          value={endMinute}
                          onChangeText={setEndMinute}
                          style={[styles.input, { flex: 1, marginLeft: 8 }]}
                          placeholder="분 (0~59)"
                        />
                      </View>
                    </View>
                  </View>

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      marginTop: 8,
                    }}
                  >
                    <Text>이날 전역 시급 사용</Text>
                    <Switch
                      value={useGlobalRateForDay}
                      onValueChange={(v) => setUseGlobalRateForDay(v)}
                    />
                  </View>

                  {!useGlobalRateForDay && (
                    <>
                      <Text style={{ marginTop: 8 }}>
                        이날 적용할 시간당 금액 (원)
                      </Text>
                      <TextInput
                        keyboardType="numeric"
                        value={inputDailyRate}
                        onChangeText={setInputDailyRate}
                        style={styles.input}
                        placeholder="예: 12000"
                      />
                      <Text style={{ fontSize: 11, color: "#666" }}>
                        체크 해제하면 전역 시급을 사용합니다.
                      </Text>
                    </>
                  )}
                </>
              ) : (
                <>
                  <Text>일급 금액 (원)</Text>
                  <TextInput
                    keyboardType="numeric"
                    value={inputDailyRate}
                    onChangeText={setInputDailyRate}
                    style={styles.input}
                    placeholder="예: 80000"
                  />
                </>
              )}

              {/* 복사/붙여넣기 버튼 추가 (저장/취소는 기존 스타일 유지) */}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  gap: 8,
                  marginTop: 10,
                }}
              >
                <TouchableOpacity
                  onPress={handleCopyCurrent}
                  style={styles.smallBtn}
                >
                  <Text>복사</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handlePasteToCurrent}
                  style={[
                    styles.smallBtn,
                    !copiedEntry && styles.smallBtnDisabled,
                  ]}
                  disabled={!copiedEntry}
                >
                  <Text style={!copiedEntry ? { color: "#aaa" } : undefined}>
                    붙여넣기
                  </Text>
                </TouchableOpacity>
              </View>

              {/* 버튼: 삭제 / 취소 / 저장 (원래 스타일 유지) */}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  marginTop: 11,
                  gap: 5,
                }}
              >
                <TouchableOpacity
                  onPress={async () => {
                    if (!selectedDateKey) return;
                    const next = { ...entries };
                    delete next[selectedDateKey];
                    await persistEntries(next);
                    closeDayModal();
                  }}
                  style={[styles.modalBtn, { backgroundColor: "#f8d7da" }]}
                >
                  <Text>삭제</Text>
                </TouchableOpacity>

                <View style={{ flexDirection: "row", gap: 5 }}>
                  <TouchableOpacity
                    onPress={closeDayModal}
                    style={styles.modalBtn}
                  >
                    <Text>취소</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={saveDayEntry}
                    style={[styles.modalBtn, { backgroundColor: "#2b8aef" }]}
                  >
                    <Text style={{ color: "#fff" }}>저장</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 10, backgroundColor: "#fff" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  navBtn: { padding: 8 },
  title: { fontSize: 18, fontWeight: "700" },
  rateBtn: { backgroundColor: "#2b8aef", padding: 8, borderRadius: 6 },
  weekHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  weekDay: { width: `${100 / 7}%`, textAlign: "center", fontWeight: "600" },
  dayCell: {
    width: `${100 / 7}%`,
    height: 120,
    borderWidth: 0.5,
    borderColor: "#eee",
    padding: 6,
    alignItems: "flex-start",
  },
  dayEmpty: {
    width: `${100 / 7}%`,
    height: 90,
    backgroundColor: "#fafafa",
    borderWidth: 0.5,
    borderColor: "#fff",
  },
  dayNum: { fontSize: 12 },
  moneyText: { fontSize: 11, color: "#111", fontWeight: "600", marginTop: 6 },
  subText: { fontSize: 10, color: "#666" },
  today: { borderColor: "#2b8aef", borderWidth: 1.5 },
  summary: {
    padding: 10,
    borderTopWidth: 1,
    borderColor: "#eee",
    marginTop: 8,
  },

  modalWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  modalBox: {
    width: "100%",
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    padding: 8,
    borderRadius: 6,
    marginTop: 6,
  },

  modalBtn: {
    padding: 10,
    borderRadius: 6,
    backgroundColor: "#eee",
    minWidth: 80,
    alignItems: "center",
  },

  modeBtn: {
    padding: 8,
    borderRadius: 6,
    backgroundColor: "#f0f0f0",
    marginRight: 8,
  },
  modeBtnActive: { backgroundColor: "#2b8aef" },

  /* 버튼 정렬 스타일 (동일 너비로 정렬) */
  modalButtonRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 6,
    minWidth: 80,
  },
  deleteButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f1a1a1",
  },
  cancelButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ccc",
  },
  saveButton: { backgroundColor: "#2b8aef" },
  modalButtonText: { fontWeight: "600", color: "#333" },

  /* 복사/붙여넣기 관련 작은 버튼 */
  smallBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: "#f0f0f0",
    alignItems: "center",
    justifyContent: "center",
  },
  smallBtnDisabled: {
    backgroundColor: "#f5f5f5",
  },
});
