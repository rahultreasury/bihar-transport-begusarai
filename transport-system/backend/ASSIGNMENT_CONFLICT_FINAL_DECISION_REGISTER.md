# Assignment Conflict Final Decision Register

## Summary
Read-only investigation identified duplicate active vehicle and driver assignment groups. Records include seed/test trips and active historical trips. No records were modified.

## Conflict Groups
- Vehicle IDs 1, 4, 11, 4976.
- Driver IDs 1, 3, 4, 3069.

## Classification
- Many records are LIKELY TEST DATA due to test trip references.
- Some records appear to be CONFIRMED OPERATIONAL DATA.
- Further evidence is required for UNCERTAIN records.

## Recommendations
- LEAVE UNCHANGED for records with uncertain business impact.
- INVESTIGATE FURTHER for all duplicate groups.
- Do not execute uniqueness migration until business rules are confirmed.

## Unique Constraint Design
The proposed partial unique indexes may be too restrictive if multiple active assignments are legitimate. Business approval is required before enforcing.

## Verdict
BLOCKED
