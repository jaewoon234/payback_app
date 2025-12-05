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

/* ---------- AdMob 대체 placeholder ---------- */
const AdMobBanner: React.FC<any> = () => {
  return (
    <View style={{ padding: 8 }}>
      <Text style={{ fontSize: 12, color: "#888" }}></Text>
    </View>
  );
};
/* ---------------------------------------------- */

const STORAGE_KEYS = {
  RATE: "@hourly_rate",
  ENTRIES: "@work_entries",
  INCLUDE_WEEKLY: "@include_weekly",
  PRESCRIBED_DAYS: "@prescribed_days",
};

const WEEKLY_HOUR_THRESHOLD = 15;

// 날짜 포맷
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

// Entry 타입
type Entry =
  | {
      mode: "hour";
      startHour: number;
      startMinute: number;
      endHour: number;
      endMinute: number;
      hours: number;
      breakMinutes?: number;
      entryRate?: number | null;
      note?: string;
    }
  | { mode: "daily"; dailyRate: number; note?: string };

export default function Index() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());

  // 데이터
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [rate, setRate] = useState<string>("");
  const [rateNum, setRateNum] = useState<number>(0);
  const [includeWeekly, setIncludeWeekly] = useState<boolean>(false);

  // ⭐ 추가: 소정근로일 (사용자가 설정)
  const [prescribedDays, setPrescribedDays] = useState<string>("5");
  const prescribedDaysNum = Number(prescribedDays) || 5;

  // 모달
  const [breakMinutes, setBreakMinutes] = useState<string>("0"); // 기본 0분
  const [rateModalVisible, setRateModalVisible] = useState(false);
  const [dayModalVisible, setDayModalVisible] = useState(false);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [noteText, setNoteText] = useState<string>("");

  // 날짜 입력 폼
  const [inputMode, setInputMode] = useState<"hour" | "daily">("hour");
  const [startHour, setStartHour] = useState<string>("");
  const [startMinute, setStartMinute] = useState<string>("");
  const [endHour, setEndHour] = useState<string>("");
  const [endMinute, setEndMinute] = useState<string>("");
  const [inputDailyRate, setInputDailyRate] = useState<string>("");
  const [useGlobalRateForDay, setUseGlobalRateForDay] = useState<boolean>(true);

  // 복사 기능
  const [copiedEntry, setCopiedEntry] = useState<Entry | null>(null);
  const saveCountRef = useRef<number>(0);

  /* ---------- 데이터 불러오기 ---------- */
  useEffect(() => {
    (async () => {
      try {
        const r = await AsyncStorage.getItem(STORAGE_KEYS.RATE);
        const e = await AsyncStorage.getItem(STORAGE_KEYS.ENTRIES);
        const incl = await AsyncStorage.getItem(STORAGE_KEYS.INCLUDE_WEEKLY);
        const pd = await AsyncStorage.getItem(STORAGE_KEYS.PRESCRIBED_DAYS);

        if (r) setRate(r);
        if (e) setEntries(JSON.parse(e));
        if (incl) setIncludeWeekly(incl === "true");
        if (pd) setPrescribedDays(pd);
      } catch (err) {
        console.log("load error", err);
      }
    })();
  }, []);

  useEffect(() => {
    setRateNum(Number(rate) || 0);
  }, [rate]);

  async function persistEntries(next: Record<string, Entry>) {
    setEntries(next);
    await AsyncStorage.setItem(STORAGE_KEYS.ENTRIES, JSON.stringify(next));
  }
  async function persistRate(next: string) {
    setRate(next);
    await AsyncStorage.setItem(STORAGE_KEYS.RATE, next.toString());
  }
  async function persistIncludeWeekly(val: boolean) {
    setIncludeWeekly(val);
    await AsyncStorage.setItem(
      STORAGE_KEYS.INCLUDE_WEEKLY,
      val ? "true" : "false"
    );
  }
  async function persistPrescribedDays(val: string) {
    setPrescribedDays(val);
    await AsyncStorage.setItem(STORAGE_KEYS.PRESCRIBED_DAYS, val);
  }

  /* ---------- 달력 ---------- */
  function getMonthGrid() {
    const dim = daysInMonth(year, month);
    const startWeekday = startOfMonthWeekday(year, month);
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
        setStartHour(String(e.startHour));
        setStartMinute(String(e.startMinute));
        setEndHour(String(e.endHour));
        setEndMinute(String(e.endMinute));
        setBreakMinutes(String(e.breakMinutes)); // ✅ 기존 휴게시간 불러오기
      } else {
        setInputMode("daily");
        setInputDailyRate(String(e.dailyRate));
      }
      setNoteText(e.note || ""); // ✅ 기존 메모 불러오기
    } else {
      setInputMode("hour");
      setStartHour("");
      setStartMinute("");
      setEndHour("");
      setEndMinute("");
      setInputDailyRate("");
      setNoteText(""); // 기본값
    }

    setDayModalVisible(true);
  }

  function closeDayModal() {
    setSelectedDateKey(null);
    setDayModalVisible(false);
  }
  /* ---------- 시간 계산 유틸 ---------- */
  function parseIntSafe(s: string) {
    const n = Number(s);
    return Number.isFinite(n) ? Math.floor(n) : NaN;
  }

  function computeHoursFromTimes(
    sH: number,
    sM: number,
    eH: number,
    eM: number,
    breakMinutes: number
  ) {
    const start = sH * 60 + sM;
    let end = eH * 60 + eM;
    let durationMin = end - start;
    if (durationMin <= 0) {
      // 다음날로 넘긴 것으로 간주
      durationMin = 24 * 60 - start + end;
    }
    durationMin -= breakMinutes;
    return Math.round((durationMin / 60) * 100) / 100;
  }

  /* ---------- 입력 -> Entry 변환 ---------- */
  function buildEntryFromInputs(): Entry | null {
    if (inputMode === "hour") {
      const sH = parseIntSafe(startHour);
      const sM = parseIntSafe(startMinute);
      const eH = parseIntSafe(endHour);
      const eM = parseIntSafe(endMinute);
      const breakMins = parseIntSafe(breakMinutes) || 0;

      return {
        mode: "hour",
        startHour: sH,
        startMinute: sM,
        endHour: eH,
        endMinute: eM,
        breakMinutes: breakMins,
        hours: computeHoursFromTimes(sH, sM, eH, eM, breakMins),
        entryRate: useGlobalRateForDay
          ? undefined
          : Number(inputDailyRate) || 0,
        note: noteText,
      };
    } else {
      const dr = Number(inputDailyRate) || 0;
      return { mode: "daily", dailyRate: dr, note: noteText } as Entry;
    }
  }

  /* ---------- 복사/붙여넣기 ---------- */
  function handleCopyCurrent() {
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
    const item = JSON.parse(JSON.stringify(copiedEntry)) as Entry;
    const next = { ...entries };
    next[selectedDateKey] = item;
    await persistEntries(next);
    Alert.alert("붙여넣기 완료", "복사된 근무 정보가 붙여넣어졌습니다.");
    closeDayModal();
  }

  /* ---------- 저장 로직 (날짜 모달) ---------- */
  async function saveDayEntry() {
    if (!selectedDateKey) return;

    if (inputMode === "hour") {
      const sH = parseIntSafe(startHour);
      const sM = parseIntSafe(startMinute);
      const eH = parseIntSafe(endHour);
      const eM = parseIntSafe(endMinute);
      const breakMins = parseIntSafe(breakMinutes) || 0;
      const hoursDecimal = computeHoursFromTimes(sH, sM, eH, eM, breakMins);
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
      if (hoursDecimal <= 0) {
        // 0시간이면 삭제 처리
        const next = { ...entries };
        delete next[selectedDateKey];
        await persistEntries(next);
        closeDayModal();
        return;
      }
      if (hoursDecimal > 24) {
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
        breakMinutes: breakMins,
        entryRate: useGlobalRateForDay
          ? undefined
          : Number(inputDailyRate) || 0,
        note: noteText,
      } as Entry;
      await persistEntries(next);
    } else {
      const dr = Number(inputDailyRate) || 0;
      if (dr < 0)
        return Alert.alert("입력 오류", "일급은 0 이상으로 입력하세요.");
      const next = { ...entries };
      if (dr <= 0) delete next[selectedDateKey];
      else
        next[selectedDateKey] = {
          mode: "daily",
          dailyRate: dr,
          note: noteText,
        } as Entry;
      await persistEntries(next);
    }

    closeDayModal();

    // (원래는 광고 노출 코드 등)
    saveCountRef.current += 1;
  }

  async function saveRateAndClose() {
    // 시급과 함께 소정근로일도 저장
    await persistRate(String(Number(rate) || 0));
    await persistPrescribedDays(String(prescribedDaysNum));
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

  /* ---------- 핵심: 주휴 계산 (법요건 반영) ---------- */

  function earningsForEntry(e: Entry) {
    if (e.mode === "hour") {
      const rate = e.entryRate ?? rateNum; // 개별 시급 없으면 전역 시급 사용
      return (e.hours ?? 0) * rate;
    } else if (e.mode === "daily") {
      return e.dailyRate ?? 0;
    }
    return 0;
  }

  function calculateTotalsForMonth() {
    const cells = getMonthGrid();
    const weeks: (Date | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

    let baseSum = 0;
    let weeklyBonus = 0;

    let totalMinutes = 0;
    let totalDays = 0;

    for (const week of weeks) {
      let weekHours = 0;
      let daysWorked = 0;

      for (const day of week) {
        if (!day) continue;
        const key = formatDateKey(day);
        const e = entries[key];
        if (e) {
          if (e.mode === "hour") {
            const h = (e as any).hours || 0;
            if (h > 0) daysWorked++;
            totalMinutes += h * 60; // 시간 → 분
            weekHours += h;
            baseSum += earningsForEntry(e);
          } else {
            const dr = (e as any).dailyRate || 0;
            if (dr > 0) daysWorked++;
            baseSum += earningsForEntry(e);
            // 일급은 시간으로 환산하지 않음(필요 시 환산 규칙 추가 가능)
          }
        }
      }
      totalDays += daysWorked;
      // 법적 조건 반영:
      // 1) 주 총 근로시간 >= 15
      // 2) 소정근로일을 '모두 개근'했을 때만 주휴지급
      if (
        includeWeekly &&
        weekHours >= WEEKLY_HOUR_THRESHOLD &&
        daysWorked === prescribedDaysNum
      ) {
        const avg = weekHours / daysWorked;
        weeklyBonus += avg * rateNum;
      }
    }
    const totalHours = Math.floor(totalMinutes / 60);
    const totalRemainMinutes = totalMinutes % 60;
    return {
      baseSum,
      weeklyBonus,
      total: baseSum + weeklyBonus,
      totalDays,
      totalHours,
      totalRemainMinutes,
    };
  }

  const totals = calculateTotalsForMonth();

  /* ---------- 렌더링 (달력, 모달 포함) ---------- */
  const cells = getMonthGrid();
  const monthName = new Date(year, month, 1).toLocaleString("ko-KR", {
    year: "numeric",
    month: "long",
  });

  return (
    <SafeAreaView style={styles.container}>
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
          onPress={() => setRateModalVisible(true)}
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
                    -{" "}
                    {`${String((e as any).endHour).padStart(2, "0")}:${String(
                      (e as any).endMinute
                    ).padStart(2, "0")} (${(e as any).hours}h)`}
                  </Text>
                ) : (
                  <Text style={styles.subText}>일급</Text>
                ))}
              {e && e.note ? (
                <Text
                  style={{
                    fontSize: 8,
                    backgroundColor: "#fffa91", // 형광색
                    padding: 1,
                    marginTop: 0,
                    borderRadius: 0,
                  }}
                >
                  {e.note}
                </Text>
              ) : null}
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
          <Text style={{ fontSize: 12, color: "#666", marginTop: 6 }}>
            소정근로일: {prescribedDaysNum}일 기준 (시급 모달에서 변경 가능)
          </Text>
          <Text style={{ fontSize: 12, color: "#666", marginTop: 4 }}>
            총 근무일: {totals.totalDays}일, 총 근무시간: {totals.totalHours}
            시간 {totals.totalRemainMinutes}분
          </Text>
        </View>
      </View>

      {/* ====== 시급 모달 (소정근로일 설정 포함) ====== */}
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

            <Text style={{ marginTop: 10 }}>소정근로일 (주 기준, 예: 5)</Text>
            <TextInput
              keyboardType="numeric"
              value={prescribedDays}
              onChangeText={setPrescribedDays}
              style={styles.input}
              placeholder="예: 5"
            />
            <Text style={{ fontSize: 12, color: "#666", marginTop: 6 }}>
              법적 기준에 맞게 '소정근로일'을 설정하세요. (예: 주5일 근무자는 5)
            </Text>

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

      {/* ====== 날짜 입력 모달 ====== */}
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

                  <Text style={{ marginTop: 3 }}>휴게시간 (분)</Text>
                  <TextInput
                    keyboardType="numeric"
                    value={breakMinutes}
                    onChangeText={setBreakMinutes}
                    style={styles.input}
                    placeholder="예: 30"
                  />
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
                  <Text style={{ marginTop: 8 }}>메모</Text>
                  <TextInput
                    value={noteText}
                    onChangeText={setNoteText}
                    style={[styles.input, { width: "100%" }]}
                    placeholder="이날 메모를 입력하세요."
                  />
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

/* ---------- 스타일 ---------- */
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
    height: 90,
    borderWidth: 0.5,
    borderColor: "#eee",
    padding: 1,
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
  moneyText: { fontSize: 9, color: "#111", fontWeight: "600", marginTop: 2 },
  subText: { fontSize: 8, color: "#666" },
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
    padding: 3,
    borderRadius: 6,
    marginTop: 1,
    width: 60, // 원하는 가로 길이(px)로 설정,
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
