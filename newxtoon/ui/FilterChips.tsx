// ui/FilterChips.tsx — UI 层：详细筛选里的一组胶囊（网站同款形式：自动换行、点选生效）。
// 选中=主题色填充白字，未选中=浅灰底。

import { Button, FlowLayout, Text, VStack } from "scripting"
import { translateFixed } from "../domain/format"
import type { FilterOption } from "../domain/types"

export function FilterChips({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: FilterOption[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <VStack alignment="leading" spacing={8}>
      <Text font="caption" fontWeight="semibold" foregroundStyle="secondaryLabel">
        {label}
      </Text>
      <FlowLayout spacing={8}>
        {options.map((option) => {
          const selected = option.value === value
          return (
            <Button
              key={option.label + option.value}
              buttonStyle="plain"
              accessibilityAddTraits={selected ? "isSelected" : undefined}
              action={() => onChange(option.value)}
            >
              <Text
                font="subheadline"
                fontWeight={selected ? "semibold" : "regular"}
                foregroundStyle={selected ? "white" : "label"}
                lineLimit={1}
                fixedSize={{ horizontal: true, vertical: false }}
                padding={{ horizontal: 14, vertical: 7 }}
                background={{
                  style: selected ? "systemBlue" : "secondarySystemBackground",
                  shape: { type: "capsule" },
                }}
              >
                {translateFixed(option.label)}
              </Text>
            </Button>
          )
        })}
      </FlowLayout>
    </VStack>
  )
}
