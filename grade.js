// 종합 능력에 따른 카드 등급(SS~E). 새 리그에서는 S가 가장 높고, SS는 키워야 나온다.
export const GRADES = [[80, 'SS'], [74, 'S'], [67, 'A'], [60, 'B'], [53, 'C'], [46, 'D']];
export const GRADE_ORDER = ['E', 'D', 'C', 'B', 'A', 'S', 'SS'];
export const gradeFromOverall = overall => GRADES.find(([min]) => overall >= min)?.[1] ?? 'E';
