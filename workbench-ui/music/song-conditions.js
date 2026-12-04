  function creationConditions(raw) {
    return {age: typeof raw?.age === 'string' ? raw.age.trim() : '', languageGoals: LanguageGoals.read(raw || {})};
  }
  function validateCreation(raw) {
    const conditions = creationConditions(raw), errors = {};
    if (!creationOptions.age.includes(conditions.age)) errors.age = '请选择学生年龄。';
    if (!conditions.languageGoals.length) errors.languageGoals = '请填写语言目标。';
    return errors;
  }
