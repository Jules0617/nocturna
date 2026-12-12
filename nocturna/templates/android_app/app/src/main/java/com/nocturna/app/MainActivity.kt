package {{PACKAGE}}

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import android.widget.Button

/**
 * {{APP_NAME}} — générée par Nocturna 🌙
 * Application Android native (Kotlin) : liste dynamique simple.
 */
class MainActivity : AppCompatActivity() {

    private val items = mutableListOf("Bienvenue dans {{APP_NAME}} !", "Élément 2", "Élément 3")
    private lateinit var adapter: ItemAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        adapter = ItemAdapter(items)
        val recycler = findViewById<RecyclerView>(R.id.recycler)
        recycler.layoutManager = LinearLayoutManager(this)
        recycler.adapter = adapter

        findViewById<Button>(R.id.btnAdd).setOnClickListener {
            items.add("Nouvel élément #${items.size + 1}")
            adapter.notifyItemInserted(items.size - 1)
        }
    }

    class ItemAdapter(private val data: List<String>) : RecyclerView.Adapter<ItemAdapter.VH>() {
        class VH(v: View) : RecyclerView.ViewHolder(v) {
            val text: TextView = v.findViewById(android.R.id.text1)
        }
        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val v = LayoutInflater.from(parent.context)
                .inflate(android.R.layout.simple_list_item_1, parent, false)
            return VH(v)
        }
        override fun onBindViewHolder(holder: VH, position: Int) {
            holder.text.text = data[position]
        }
        override fun getItemCount() = data.size
    }
}
