import test from "node:test";
import assert from "node:assert/strict";
import { mergeCandidateProfileDraft, validateCandidateProfileDraft } from "../dist/services/candidate-profile-review.js";

const complete = {
  fullName:"Ana Pérez",email:"ana@example.com",phone:"+54 11 1234-5678",
  city:"Morón",province:"Buenos Aires",targetRoles:["Operaria"],
  preferredLocations:["Morón"],workModality:"onsite",workSchedule:"full_time",
  availability:"immediate",hasExperience:false,workExperience:[],education:[],
  skills:[],licenses:[],languages:[],salaryCurrency:"ARS",salaryPeriod:"monthly",
  salaryNegotiable:false
};

test("profile draft validation requires all domain fields and preferred location",()=>{
  assert.equal(validateCandidateProfileDraft(complete).valid,true);
  const missing=validateCandidateProfileDraft({...complete,preferredLocations:[]});
  assert.equal(missing.valid,false);
  assert.ok(missing.missingRequiredFields.includes("preferredLocations"));
});
test("profile patch accepts only editable candidate fields",()=>{
  const merged=mergeCandidateProfileDraft({fullName:"Ana"}, {phone:"12345678",isAdmin:true});
  assert.deepEqual(merged.changedFields,["phone"]);
  assert.deepEqual(merged.errors,["PROFILE_FIELD_NOT_EDITABLE"]);
  assert.equal(merged.profile.isAdmin,undefined);
});
test("profile validation rejects invalid enums and contradictory experience",()=>{
  const invalid=validateCandidateProfileDraft({...complete,workModality:"anywhere",hasExperience:false,workExperience:[{role:"Operaria",startDate:"2024-01",current:true}]});
  assert.equal(invalid.valid,false);
  assert.ok(invalid.errors.includes("WORK_MODALITY_INVALID"));
  assert.ok(invalid.errors.includes("EXPERIENCE_CONTRADICTION"));
});
test("profile draft does not silently invent required boolean answers",()=>{
  const {hasExperience,...withoutExperience}=complete;
  const result=validateCandidateProfileDraft(withoutExperience);
  assert.ok(result.missingRequiredFields.includes("hasExperience"));
});
